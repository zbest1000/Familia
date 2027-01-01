// Writes what the widgets and Siri read, and wipes it. As lib/reminders/keep.ts does with reminders.
//
// Other people see widgets. So nothing about health is in what is written until its switch is on,
// and everything goes when they sign out. An iPhone has files that only this app and its widgets can
// read (modules/glance). On Android the app draws its widgets itself, from expo-secure-store.

import { t } from "@familia/copy";
import {
  FromWatch,
  Glance,
  GlanceSettled,
  isUpToDate,
  readGlanceFile,
  type EmergencyView,
  type GlanceWhose,
} from "@familia/domain";
import { Platform } from "react-native";

import * as phone from "../../../modules/glance";
import { drawWidgets } from "../../widgets/draw";
import { api, getUserId } from "../api";
import { atSignOut, type WhyOver } from "../at-sign-out";
import { oneByOne, type InParts } from "../in-parts";
import { notice } from "../notice";
import { zoneHere } from "../reminders/phone";

import { forWidgets } from "./file";
import { makeState } from "./for-watch";
import { dropOld, ownerIn } from "./kept-actions";
import { headOf, makeAllergies, makeDoses, makeGlance, type Asked } from "./make";
import {
  readSwitches,
  removeSwitches,
  WIDGETS,
  writeSwitches,
  type SwitchName,
  type WidgetSwitch,
} from "./switches";
import {
  cardFailed,
  empty,
  emptyAgain,
  hasWatchApp,
  leftBehind,
  sendCard,
  sendState,
  startCard,
  stateNow,
  stateWithout,
  takeSaid,
  watchNow,
  type OnWatch,
} from "./watch";
import { beginTurn, ownerOf, readWhose, removeWhose } from "./whose";

/** Whether this build can have widgets. An iPhone needs the module. */
export const hasWidgets = (): boolean => phone.canKeep || Platform.OS === "android";

const ON_IPHONE: InParts = {
  read: () => phone.read("glance"),
  write: async (json, isWanted) => {
    if (!isWanted()) throw new Error("not wanted any more");
    await phone.write("glance", json);
  },
  remove: () => phone.remove("glance"),
};
const file = phone.canKeep ? ON_IPHONE : forWidgets;
/** As the widgets, the watch and Siri call it, or they would take a file for one of another place. */
const zoneOutside = (): string => phone.zone() ?? zoneHere();
const readGlance = async () => readGlanceFile(Glance, await file.read());

/**
 * After each change. On Android the app draws them itself, and never hears whether that worked: see
 * `drawWidgets`. So there each `refresh` draws them too.
 */
const drawAgain = (first?: ReadonlySet<WidgetSwitch>): Promise<void> =>
  phone.canKeep ? phone.reloadWidgets() : drawWidgets(first);

// ---- What the page shows ----

export type GlanceView = {
  /** Also one that they turned off, for as long as its part could not be removed. */
  on: ReadonlySet<SwitchName>;
  /** On, but nothing could be loaded for it yet. The widget doesn't show it then. */
  notYet: ReadonlySet<SwitchName>;
  /** Null without a watch. */
  watch: OnWatch | null;
};

/** Null while nobody knows. */
let view: GlanceView | null = null;
let hearing: Array<() => void> = [];
export const glanceNow = (): GlanceView | null => view;
export function onGlance(fn: () => void): () => void {
  hearing.push(fn);
  return () => {
    hearing = hearing.filter((one) => one !== fn);
  };
}
function say(now: GlanceView | null): void {
  view = now;
  for (const fn of hearing) fn();
}

// ---- One after the other ----

/** Goes up when what was begun may write nothing any more. */
let session = 0;
/** Only for what is on the phone. Nothing in it waits for the API, so a wipe never does either. */
const inTurn = oneByOne();

type Mine = { userId: string; isOver: () => boolean };
/** Null if nobody is signed in, or if there is nothing to write for. */
function mine(): Mine | null {
  const userId = getUserId();
  const now = session;
  if (!userId || !hasWidgets()) return null;
  return { userId, isOver: () => now !== session || getUserId() !== userId };
}
class Over extends Error {}
const check = ({ isOver }: Mine): void => {
  if (isOver()) throw new Over("someone else is here by now, or nobody");
};

/** What outbox.ts needs, for the one who is here now. */
export type ForOutbox = Pick<Mine, "isOver"> & {
  /** What `GlanceWhose` calls them. It also drops all that is of anyone else, so do it first. */
  begin: () => Promise<string>;
  /** Never beside a write or a wipe. It fails if they are not here any more. */
  inTurn: <T>(job: () => Promise<T>) => Promise<T>;
};
/** Null if there is nobody, if their account can't be used, or without the module. */
export function forOutbox(): ForOutbox | null {
  const who = phone.canKeep && !isResting ? mine() : null;
  return (
    who && {
      isOver: who.isOver,
      begin: () => inTurn(async () => (await begin(who)).whose.owner),
      inTurn: (job) =>
        inTurn(async () => {
          check(who);
          return job();
        }),
    }
  );
}
/** What `GlanceWhose` calls whoever is here, also while nothing can be sent. Null for nobody. */
export async function ownerHere(): Promise<string | null> {
  const userId = getUserId();
  return userId && ownerOf(userId);
}

// ---- Wiping ----

/** Each of them, also if another one fails. Fails if one did. */
async function all(jobs: (() => Promise<unknown>)[]): Promise<void> {
  const done = await Promise.allSettled(jobs.map(async (job) => job()));
  if (done.some(({ status }) => status === "rejected")) throw new Error("something is left");
}

/** What came from the watch or Siri, of those for whom `isGone` says so. */
async function dropActions(isGone: (owner: string | null) => boolean): Promise<void> {
  const gone = (await phone.actions()).filter(({ json }) => isGone(ownerIn(json)));
  await all(gone.map((one) => () => phone.removeAction(one.id)));
}
/** What became of them, which only the same person is told. Also one that nobody can read. */
async function dropSettled(owner: string): Promise<void> {
  const json = await phone.read("settled");
  if (json === null || readGlanceFile(GlanceSettled, json)?.owner === owner) return;
  await phone.remove("settled");
}
/**
 * Android: the widgets were drawn after the last wipe, and nothing was written since. A sign-out wipes
 * twice, here and as soon as there is a screen without anyone. To draw the same again can remove
 * the new pictures while the home screen is still loading them.
 */
let isDrawnEmpty = false;

/** `shown`: what was on, so that it goes from the home screen first. */
async function wipe(why: WhyOver, shown?: ReadonlySet<WidgetSwitch>): Promise<void> {
  const onIPhone = [
    // Without it nothing new is taken from the watch or Siri.
    () => phone.remove("whose"),
    () => phone.remove("doses"),
    () => phone.remove("waiting"),
    // If the session only ended, the same person may come back for what waits, and for what became
    // of the rest. But not for longer than if they were here.
    ...(why === "signedOut"
      ? [() => phone.remove("settled"), () => dropActions(() => true)]
      : [dropOld]),
  ];
  const there = [...(phone.canKeep ? onIPhone : []), ...(hasWidgets() ? [file.remove] : [])];
  await all([
    // The systems keep pictures of what was there, so they draw anew, also if something is left.
    async () => {
      try {
        await all(there);
      } finally {
        if (phone.canKeep || !isDrawnEmpty) await drawAgain(shown);
      }
      isDrawnEmpty = true;
    },
    // The widgets don't wait for the watch: iOS can take a while to say if there is one.
    ...(phone.canKeep ? [() => empty(why)] : []),
    removeSwitches,
    removeWhose,
  ]);
}

/**
 * They signed out, or the session is over. Fails if something may still be there, but see
 * `drawWidgets`: a start without anyone does it again.
 */
export function forget(why: WhyOver): Promise<void> {
  session++;
  waiting = null;
  cardAt = undefined;
  isResting = false;
  const shown = new Set(WIDGETS.filter((name) => view?.on.has(name)));
  say(null);
  return inTurn(() => wipe(why, shown));
}
atSignOut((_, why) => forget(why));

/** While nobody can send: what waits is not kept for longer because of that. */
export async function forgetOld(): Promise<void> {
  if (phone.canKeep) await inTurn(dropOld);
}

/** From `rest` until the next `refresh`. */
let isResting = false;

/**
 * The account can't be used now. What is turned on stays, for when it can be again. Fails if
 * something may still be there.
 */
export function rest(): Promise<void> {
  session++;
  waiting = null;
  cardAt = undefined;
  isResting = true;
  return inTurn(async () => {
    if (!hasWidgets()) return;
    // Nothing is sent now, but nothing stays for longer because of that.
    // The card stays on the watch, as the copy stays on this phone.
    const onIPhone = [() => phone.remove("doses"), () => phone.remove("waiting"), dropOld];
    const there = [file.remove, ...(phone.canKeep ? onIPhone : [])];
    await all([
      ...(phone.canKeep ? [emptyDosesOnWatch] : []),
      () => all(there).finally(() => drawAgain()),
    ]);
  });
}

/** The times go from the watch and its face. Without anyone here, `empty` has done it. */
async function emptyDosesOnWatch(): Promise<void> {
  const whose = await readWhose();
  if (!whose) return;
  const on = await readSwitches(whose.turn);
  const state = await stateWithout(whose, new Set([...on].filter((one) => one === "watchCard")));
  if (state) await sendState(state);
}

// ---- Writing ----

async function write(who: Mine, glance: Glance): Promise<void> {
  check(who);
  isDrawnEmpty = false;
  await file.write(JSON.stringify(glance), () => !who.isOver());
  await drawAgain().catch(() => undefined);
}

const partsOf = (glance: Glance): WidgetSwitch[] =>
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  WIDGETS.filter((name) => glance[name] !== undefined);

/** Takes out what is not turned on. It needs no connection. Fails if it may still be there. */
async function takeOut(who: Mine, whose: GlanceWhose, on: ReadonlySet<SwitchName>): Promise<void> {
  check(who);
  const { turn } = whose;
  if (phone.canKeep && !on.has("siri")) await phone.remove("doses");
  // Before the widgets are drawn anew below.
  if (phone.canKeep && !on.has("nextDose")) await phone.remove("waiting");
  if (phone.canKeep) await takeOutOfWatch(whose, on);
  const before = await readGlance();
  const isTheirs = before?.turn === turn;
  if (isTheirs && partsOf(before).every((name) => on.has(name))) return;
  const zone = zoneOutside();
  const { nextDose, checkIn, allergies, ...head } = isTheirs
    ? before
    : { ...headOf({ turn, at: new Date(), timeZone: zone }) };
  const left: Glance = {
    ...head,
    ...(nextDose && on.has("nextDose") && { nextDose }),
    ...(checkIn && on.has("checkIn") && { checkIn }),
    ...(allergies && on.has("allergies") && { allergies }),
  };
  try {
    await write(who, left);
  } catch (err) {
    if (err instanceof Over) throw err;
    // Then rather nothing at all. The other widgets have theirs again with the next answer.
    await file.remove();
    await drawAgain().catch(() => undefined);
  }
}

/** The same for what goes to the watch. Once it is off here, only the watch can say that it is gone. */
async function takeOutOfWatch(whose: GlanceWhose, on: ReadonlySet<SwitchName>): Promise<void> {
  const state = await stateWithout(whose, on);
  if (state) await sendState(state);
}

/** Who it is for, and what is on. Makes a new turn for someone who has just signed in. */
async function begin(who: Mine): Promise<{ whose: GlanceWhose; on: Set<SwitchName> }> {
  check(who);
  const owner = await ownerOf(who.userId);
  let whose = await readWhose();
  if (whose?.owner !== owner) {
    // Of somebody else, or nobody knows of whom: nothing of it may be here for this one.
    await wipe("ended");
    if (phone.canKeep) await dropActions((one) => one === null);
    check(who);
    whose = await beginTurn(owner);
    if (phone.canKeep) await tellWhatIsLeft(owner);
  }
  if (phone.canKeep) {
    await dropActions((one) => one !== null && one !== owner);
    await dropSettled(owner);
    check(who);
    const json = JSON.stringify(whose);
    if ((await phone.read("whose")) !== json) await phone.write("whose", json);
  }
  const on = await readSwitches(whose.turn);
  await takeOut(who, whose, on);
  return { whose, on };
}

/** Once, just after they have signed in. Nobody else is told that it is a card, or whose. */
async function tellWhatIsLeft(owner: string): Promise<void> {
  const left = await leftBehind(owner).catch(() => null);
  if (!left) return;
  const words = left === "card" ? "phone.out.signIn.card" : "phone.out.signIn.other";
  notice.show(t("en", "phone.out.watch"), t("en", words));
}

/** Reads what is on and what is there, for the page. Fails if the phone can't tell. */
async function see(who: Mine, turn: string): Promise<void> {
  const on = await readSwitches(turn);
  const glance = await readGlance();
  const there = new Set<SwitchName>(glance ? partsOf(glance) : []);
  let watch: OnWatch | null = null;
  if (phone.canKeep) {
    if ((await phone.read("doses")) !== null) there.add("siri");
    const state = await stateNow(turn);
    if (state?.face) there.add("watchFace");
    if (state?.doses) there.add("watchDoses");
    if (state?.card.is === "keep") there.add("watchCard");
    watch = await watchNow(turn, on);
  }
  if (who.isOver()) return;
  say({
    ...{ on: new Set([...on, ...there]), watch },
    notYet: new Set([...on].filter((n) => !there.has(n))),
  });
}

/** `updatedAt` of the card that was last asked for here, and null if there was none. */
let cardAt: string | null | undefined;

/**
 * How often something was saved here, and up to which of these the card was looked at. A save can take
 * an allergy off the card or make it sensitive, and then the widget may not go on naming it.
 */
let saves = 0;
let savesInCard = 0;

/** Undefined for what isn't wanted, so that nothing is asked that no switch needs. */
const askFor = async <T>(isWanted: boolean, ask: () => Promise<T>) =>
  isWanted ? { said: await ask() } : undefined;

/** What is for the watch never holds up the widgets, and comes again with the next news. */
async function tellWatch(
  who: Mine,
  whose: GlanceWhose,
  on: ReadonlySet<SwitchName>,
  news: Parameters<typeof makeState>[3],
  card?: EmergencyView | null,
): Promise<void> {
  if (!phone.canKeep) return;
  check(who);
  try {
    // Nothing is kept for a watch that isn't there.
    if (!(await hasWatchApp())) return await phone.remove("forWatch");
    // Before the card: the watch keeps one only if its state says so.
    await sendState(makeState(whose, on, await stateNow(whose.turn), news));
    if (card && on.has("watchCard")) await sendCard(whose.turn, card);
  } catch {
    // For example while the phone is locked.
  }
}

async function bringUpToDate(who: Mine): Promise<void> {
  const { whose, on } = await inTurn(async () => {
    await hear().catch(() => undefined);
    try {
      return await begin(who);
    } finally {
      // Also if nothing is on and nothing has changed, and before the API is asked: a drawing that
      // failed, or that the app was closed before, may have left what was turned off.
      if (!phone.canKeep) await drawAgain().catch(() => undefined);
    }
  });
  const { turn } = whose;
  const hasWatch = await hasWatchApp().catch(() => false);
  const isOn = (here: readonly SwitchName[], there: readonly SwitchName[]) =>
    here.some((name) => on.has(name)) || (hasWatch && there.some((name) => on.has(name)));
  if (on.size > 0) {
    const asked: Asked = { turn, at: new Date(), timeZone: zoneOutside() };
    const savesBefore = saves;
    const [doses, checkIn, card] = await Promise.allSettled([
      askFor(isOn(["nextDose", "siri"], ["watchFace", "watchDoses"]), () =>
        api.getComingDoses(asked.timeZone),
      ),
      askFor(on.has("checkIn"), async () => (await api.listCheckIns(1))[0] ?? null),
      askFor(isOn(["allergies"], ["watchCard"]), () => api.shownEmergencyCard()),
    ]);
    await inTurn(async () => {
      check(who);
      // One may have been turned off meanwhile.
      const still = await readSwitches(turn);
      if (card.status === "fulfilled" && card.value) {
        cardAt = card.value.said.card?.updatedAt ?? null;
        if (cardAt === null && withoutCard(still)) await writeSwitches(turn, still);
      }
      const before = await readGlance();
      const mayBeOther = savesBefore > savesInCard;
      await write(who, merged(asked, still, before, { doses, checkIn, card, mayBeOther }));
      savesInCard = Math.max(savesInCard, savesBefore);
      if (phone.canKeep && still.has("siri") && doses.status === "fulfilled" && doses.value) {
        const forSiri = makeDoses(asked, doses.value.said);
        check(who);
        await (forSiri ? phone.write("doses", JSON.stringify(forSiri)) : phone.remove("doses"));
      }
      const news = { asked, coming: saidIn(doses), cardAt: saidAt(card) };
      await tellWatch(who, whose, still, news, saidIn(card)?.card);
    });
  } else {
    // Also without a switch: that somebody is signed in, so that a check-in can be made there.
    await inTurn(() => tellWatch(who, whose, on, { cardAt }));
  }
  await inTurn(() => see(who, turn));
}

type Answer<T> = PromiseSettledResult<{ said: T } | undefined>;
const saidIn = <T>(answer: Answer<T>): T | undefined =>
  answer.status === "fulfilled" ? answer.value?.said : undefined;

/** `updatedAt` of the card, null if there is none, and undefined if nobody knows now. */
const saidAt = (answer: Answer<{ card: { updatedAt: string } | null }>) => {
  const said = saidIn(answer);
  return said ? (said.card?.updatedAt ?? null) : cardAt;
};

/** The new answers, and what was there for what got none. That stays until it is too old. */
function merged(
  asked: Asked,
  on: ReadonlySet<SwitchName>,
  before: Glance | null,
  answers: {
    doses: Answer<Awaited<ReturnType<typeof api.getComingDoses>>>;
    checkIn: Answer<Awaited<ReturnType<typeof api.listCheckIns>>[number] | null>;
    card: Answer<Awaited<ReturnType<typeof api.shownEmergencyCard>>>;
    /** Whether the card may be another one than in `before`. */
    mayBeOther: boolean;
  },
): Glance {
  const { doses, checkIn, card, mayBeOther } = answers;
  const shown = saidIn(card);
  // They say themselves how old they are.
  const allergies = !on.has("allergies")
    ? undefined
    : shown
      ? shown.card
        ? makeAllergies(asked, { ...shown, card: shown.card })
        : undefined
      : before?.allergies && {
          ...before.allergies,
          // Only how many, until it is loaded again.
          ...(mayBeOther && { names: null }),
        };
  const made = makeGlance(asked, {
    ...(on.has("nextDose") && { coming: saidIn(doses) }),
    ...(on.has("checkIn") && { lastCheckIn: saidIn(checkIn) }),
    ...(allergies && { allergies }),
  });
  const old = {
    ...(on.has("nextDose") &&
      doses.status === "rejected" &&
      before?.nextDose && { nextDose: before.nextDose }),
    ...(on.has("checkIn") &&
      checkIn.status === "rejected" &&
      before?.checkIn && { checkIn: before.checkIn }),
  };
  if (!before || Object.keys(old).length === 0) return made;
  const { writtenAt, freshUntil, timeZone } = before;
  const hasNews = made.nextDose !== undefined || made.checkIn !== undefined;
  // What is new never waits for the other one: a dose that was taken must not go on being asked for.
  if (hasNews && !isUpToDate(before, asked.at, asked.timeZone)) return made;
  // The two share one time at which they are too old: that of the older one.
  const until = hasNews && made.freshUntil < freshUntil ? made.freshUntil : freshUntil;
  return { ...made, ...old, writtenAt, freshUntil: until, timeZone };
}

/** One question to the API after the other, or an old answer could come last. */
const inOrder = oneByOne();
let waiting: Promise<void> | null = null;

/**
 * Brings what is outside the app up to date. Call it when the app opens and after a change of
 * anything that is shown there. It never fails: what is there stays until it is too old. `afterSave`:
 * something was just saved here.
 */
export function refresh({ afterSave = false } = {}): Promise<void> {
  if (afterSave) saves++;
  isResting = false;
  if (waiting) return waiting;
  const who = mine();
  if (!who) return Promise.resolve();
  const job = inOrder(async () => {
    // From here on a change can come too late for this one.
    if (waiting === job) waiting = null;
    if (!who.isOver()) await bringUpToDate(who);
  }).catch(() => undefined);
  waiting = job;
  return job;
}

/** Only looks at what is on. For the page. Fails if the phone can't tell. */
export async function look(): Promise<void> {
  const who = mine();
  if (!who) throw new Error("there is nobody to look for, or nothing");
  await inTurn(async () => see(who, (await begin(who)).whose.turn));
}

/**
 * Fails if it could not be kept, or if what was turned off is still in the file. If only its drawing
 * failed on Android, the next `refresh` takes it away.
 */
export async function turnSwitch(name: SwitchName, isOn: boolean): Promise<void> {
  const who = mine();
  if (!who) throw new Error("there is nobody to keep it for");
  await inTurn(async () => {
    const { whose, on } = await begin(who);
    if (isOn) on.add(name);
    else on.delete(name);
    check(who);
    if (name === "watchCard") startCard();
    await writeSwitches(whose.turn, on);
    try {
      if (!isOn) await takeOut(who, whose, on);
    } finally {
      await see(who, whose.turn);
    }
  });
  if (isOn && !who.isOver()) await refresh();
}

/** Or a card that they make one day would show by itself. Says if something was on. */
function withoutCard(on: Set<SwitchName>): boolean {
  const [allergies, watchCard] = [on.delete("allergies"), on.delete("watchCard")];
  return allergies || watchCard;
}

/** The card is gone, so it goes from everywhere, without asking the API. */
async function dropCard(who: Mine): Promise<void> {
  const { whose, on } = await begin(who);
  if (withoutCard(on)) {
    check(who);
    await writeSwitches(whose.turn, on);
    await takeOut(who, whose, on);
  }
  check(who);
  cardAt = null;
  const state = phone.canKeep ? await stateWithout(whose, on, null) : null;
  if (state) await sendState(state);
  await see(who, whose.turn);
}

/**
 * Another page has loaded the card. If it is another one than before, or nobody knows which one is
 * in the widgets, they follow. It never fails.
 */
export function heardOfCard(updatedAt: string | null): void {
  const who = mine();
  if (!who || isResting || cardAt === updatedAt) return;
  const isGone =
    updatedAt === null ? inTurn(() => dropCard(who)).catch(() => undefined) : undefined;
  // After what is asked for now: that may bring the same news. And only then is it surely known what
  // is on.
  void inOrder(async () => {
    await isGone;
    if (who.isOver() || cardAt === updatedAt) return;
    const isNew = cardAt === null;
    if (!view || view.on.has("allergies") || view.on.has("watchCard")) void refresh();
    else if (isNew) {
      // The watch says that there is none, and now there is one.
      cardAt = updatedAt;
      void refresh();
    }
  });
}

// ---- What the watch says ----

/** What could not be kept yet, because the phone was locked. */
let unheard: FromWatch | null = null;

/** Only in a turn. Fails while the phone can't keep it. */
async function hear(): Promise<void> {
  const said = unheard;
  if (!said) return;
  const { refusesCard } = await takeSaid(said);
  if (unheard === said) unheard = null;
  if (!refusesCard) return;
  // Or the card would go there by itself once the watch has a passcode.
  const whose = await readWhose();
  if (!whose) return;
  const on = await readSwitches(whose.turn);
  if (!on.delete("watchCard")) return;
  await writeSwitches(whose.turn, on);
  await takeOutOfWatch(whose, on);
}

/** The watch tells what it has, also while nobody is signed in here. It never fails. */
export async function heardOfWatch(json: string | null): Promise<void> {
  unheard = readGlanceFile(FromWatch, json) ?? unheard;
  await inTurn(hear).catch(() => undefined);
  await lookAgain();
}
/**
 * They use another watch now. Once someone is here, `refresh` sends it all of theirs. Until then, and
 * while their account can't be used, it still has to hear what goes. It never fails.
 */
export async function heardOfOtherWatch(): Promise<void> {
  if (getUserId() && !isResting) return;
  await inTurn(isResting ? emptyDosesOnWatch : emptyAgain).catch(() => undefined);
}
/** iOS could not bring the card there. It never fails. */
export async function heardOfFailedCard(): Promise<void> {
  cardFailed();
  await lookAgain();
}
/** Only if a page may be there to see it. */
async function lookAgain(): Promise<void> {
  if (view && !isResting) await look().catch(() => undefined);
}
