// The way to the watch: what it was sent, what it has said, and what may still be on it. See sections
// 4.7 and 5.5 of docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md. for-watch.ts makes what
// is sent, and keep.ts decides when. All of it runs in the turns of keep.ts, never beside a write.
//
// A watch learns something only when our app runs on it. So nothing here counts as there, or as gone,
// before the watch has said so itself.

import {
  ForWatch,
  GlanceSettled,
  readGlanceFile,
  type EmergencyView,
  type FromWatch,
} from "@familia/domain";
import * as SecureStore from "expo-secure-store";

import * as phone from "../../../modules/glance";
import { onlyHere } from "../in-parts";

import { makeWatchCard, NOBODY, resultsFor, type WatchState } from "./for-watch";

import type { SwitchName } from "./switches";
import type { WhyOver } from "../at-sign-out";

const KEY = "familia.glance.watch";

type Parts = { face: boolean; doses: boolean; card: boolean };
const NO_PARTS: Parts = { face: false, doses: false, card: false };

/**
 * What the phone knows of the watch. Nothing in it says who somebody is, or anything of their health.
 * It stays after they sign out: the numbers must go on, and a card may still be there.
 */
type Note = {
  /** The number of the newest state. The watch takes only a higher one than it has. */
  n: number;
  /** When that state was made. */
  at: string | null;
  /** Whether iOS has taken it. */
  isSent: boolean;
  /** Whose the newest state is. Null: nobody's. */
  turn: string | null;
  owner: string | null;
  /** Whether it says that the card stays. */
  keepsCard: boolean;
  /** What may be there of this sign-in, as long as the watch hasn't said that it is gone. */
  mayHave: Parts;
  said: FromWatch | null;
  /** The watch has every result from before this moment. */
  toldUntil: string | null;
  /** The first state after "Sign out", until the watch has it: its actions go then. */
  drop: number | null;
  /** That a watch may still have something of an earlier sign-in, until it has state `n`. */
  left: { owner: string; hasCard: boolean; n: number } | null;
  /** The state that ended the earlier sign-in. What a watch says of one before it is not of this one. */
  since: number;
};
const NEW: Note = {
  ...{ n: 0, at: null, isSent: false, turn: null, owner: null, keepsCard: false },
  ...{ mayHave: NO_PARTS, said: null, toldUntil: null, drop: null, left: null, since: 0 },
};

/** Only this app writes it, so what can't be made out is as good as none. */
async function readNote(): Promise<Note> {
  const text = await SecureStore.getItemAsync(KEY);
  try {
    return { ...NEW, ...(JSON.parse(text ?? "{}") as Partial<Note>) };
  } catch {
    return NEW;
  }
}
const writeNote = (note: Note): Promise<void> =>
  SecureStore.setItemAsync(KEY, JSON.stringify(note), onlyHere());

/** By the clock, so that it also goes up if the phone has lost the last one. */
const after = (n: number) => Math.max(n + 1, Math.floor(Date.now() / 1000));

// ---- Only until the app ends ----

/** The card that iOS has last, to send it again without asking the API. */
let lastCard: { updatedAt: string; json: string } | null = null;
let hasFailed = false;
/** The watch has said that the card is gone, since the page said that it goes. */
let isGone = false;
/** For which state something was sent once more. Only once each, or a watch without room could ask for ever. */
let againState = 0;
let againCard = 0;

export const hasWatchApp = async (): Promise<boolean> =>
  phone.canKeep && (await phone.watch()).hasApp;

/** The newest state, as far as it is of this sign-in. */
export async function stateNow(turn: string): Promise<WatchState | null> {
  const state = readGlanceFile(ForWatch, await phone.read("forWatch"));
  return state?.turn === turn ? state : null;
}

async function make(state: WatchState, note: Note): Promise<string> {
  const file = readGlanceFile(GlanceSettled, await phone.read("settled"));
  const theirs = file !== null && file.owner === state.owner ? file : null;
  const { turn, owner, doses, face, card } = state;
  const all: ForWatch = {
    ...{ v: 1, n: note.n, turn, owner, doses, face, card },
    dropActions: note.drop !== null,
    settled: resultsFor(theirs, note.said?.open ?? [], note.toldUntil),
  };
  return JSON.stringify(all);
}

/** Fails if what was taken out of it may still be in our own file. It can't tell if the watch has it. */
export async function sendState(state: WatchState): Promise<void> {
  const before = await readNote();
  const { doses, face, card, turn, owner } = state;
  const note: Note = {
    ...before,
    ...{ n: after(before.n), at: new Date().toISOString(), isSent: false, turn, owner },
    keepsCard: card.is === "keep",
    mayHave: {
      face: before.mayHave.face || face !== null,
      doses: before.mayHave.doses || doses !== null,
      card: before.mayHave.card || card.is === "keep",
    },
  };
  // First: a number that is used twice would be ignored there.
  await writeNote(note);
  const json = await make(state, note);
  await phone.write("forWatch", json).catch(() => phone.remove("forWatch"));
  if (!note.keepsCard) await stopCard();
  await phone.sendToWatch(json).catch(() => undefined);
}

/** One that is on its way must not come after it was taken back. */
async function stopCard(): Promise<void> {
  lastCard = null;
  hasFailed = false;
  await phone.sendCard(null);
}

/** Only if the watch doesn't have this one, and has a passcode as far as anyone knows. */
export async function sendCard(turn: string, card: EmergencyView): Promise<void> {
  const { said } = await readNote();
  if (said?.cardUpdatedAt === card.updatedAt) return;
  if (said?.hasCode === false && said.cardUpdatedAt === null) return;
  if (lastCard?.updatedAt === card.updatedAt && !hasFailed) return;
  try {
    const json = JSON.stringify({ v: 1, turn, card: makeWatchCard(card) });
    await phone.sendCard(json);
    lastCard = { updatedAt: card.updatedAt, json };
    hasFailed = false;
  } catch {
    hasFailed = true;
  }
}
/** iOS could not bring it there. */
export function cardFailed(): void {
  hasFailed = true;
}
/** They have pressed "Keep it on my watch", or "Remove": what was said before is over. */
export function startCard(): void {
  lastCard = null;
  hasFailed = false;
  isGone = false;
}

/**
 * Nobody is signed in any more. It can't be told if the watch hears of it, so one mark stays:
 * `leftBehind`. Fails if something may still be on the phone or on its way.
 */
export async function empty(why: WhyOver): Promise<void> {
  await phone.remove("forWatch");
  isGone = false;
  await stopCard();
  const before = await readNote();
  const dropsNow = why === "signedOut" && before.drop === null;
  // A start without anyone wipes again. What iOS has already needn't go twice.
  if (before.turn === null && before.isSent && !dropsNow) return;
  const hasApp = await hasWatchApp();
  // There never was a watch.
  if (before.n === 0 && !hasApp) return;
  const n = after(before.n);
  const { owner, mayHave } = before;
  const hasMore = owner !== null && Object.values(mayHave).some(Boolean);
  const note: Note = {
    ...NEW,
    ...{ n, since: n, at: new Date().toISOString() },
    drop: dropsNow ? n : before.drop,
    left: hasMore ? { owner, hasCard: mayHave.card, n } : before.left,
  };
  await writeNote(note);
  if (!hasApp) return;
  try {
    await phone.sendToWatch(await make(NOBODY, note));
  } catch (err) {
    // It is tried again at the next start. Only if something may be there is it worth a word.
    if (note.left || note.drop !== null) throw err;
    return;
  }
  await writeNote({ ...note, isSent: true });
}

/** What may still be on a watch of an earlier sign-in, for the words at the next one. */
export async function leftBehind(owner: string): Promise<"card" | "other" | null> {
  const { left } = await readNote();
  if (!left || !(await phone.watch()).isPaired) return null;
  return left.owner === owner && left.hasCard ? "card" : "other";
}

/** Whether doses can be marked on a watch that hasn't answered since the last state. */
export async function mayHaveMarks(): Promise<boolean> {
  if (!phone.canKeep) return false;
  const { n, mayHave, said } = await readNote();
  return mayHave.doses && (said?.n ?? 0) < n && (await hasWatchApp());
}

/**
 * The watch tells what it has. `refusesCard`: it has no passcode, so it didn't take the card. Fails
 * if the phone can't keep what it said, for example while it is locked.
 */
export async function takeSaid(all: FromWatch): Promise<{ refusesCard: boolean }> {
  const before = await readNote();
  const isOfNow = all.n >= before.since;
  const said = isOfNow ? all : { ...all, hasFace: false, hasDoses: false, cardUpdatedAt: null };
  const isNewest = said.n >= before.n;
  const { left, drop, turn, keepsCard } = before;
  const note: Note = {
    ...before,
    n: Math.max(before.n, said.n),
    said,
    left: left && said.n >= left.n ? null : left,
    drop: drop !== null && said.n >= drop ? null : drop,
    ...(isNewest && {
      toldUntil: before.at,
      mayHave: {
        ...{ face: said.hasFace, doses: said.hasDoses },
        card: said.cardUpdatedAt !== null || keepsCard,
      },
    }),
  };
  await writeNote(note);
  if (before.mayHave.card && !note.mayHave.card) isGone = true;
  const refusesCard = isNewest && keepsCard && said.hasCode === false && !said.cardUpdatedAt;
  await sendAgain(said, note, turn).catch(() => undefined);
  return { refusesCard };
}

/** Our app is new on that watch, or what was sent didn't arrive. */
async function sendAgain(said: FromWatch, note: Note, turn: string | null): Promise<void> {
  if (said.n < note.n) {
    if (againState === note.n) return;
    againState = note.n;
    const state = turn === null ? NOBODY : await stateNow(turn);
    if (state) await phone.sendToWatch(await make(state, note));
    return;
  }
  // The card can come before the state that lets it stay. Then the watch doesn't take it.
  const isMissing = note.keepsCard && lastCard && said.cardUpdatedAt !== lastCard.updatedAt;
  const isRefused = said.hasCode === false && said.cardUpdatedAt === null;
  if (!isMissing || isRefused || againCard === note.n) return;
  againCard = note.n;
  await phone.sendCard(lastCard?.json ?? null);
}

// ---- What the page says ----

export type OnWatch = {
  hasApp: boolean;
  /** Null if the system of the watch doesn't say. */
  hasCode: boolean | null;
  /** "coming": turned on, and not there yet. "still": turned off, and maybe there. */
  face: "coming" | "still" | null;
  doses: "coming" | "still" | null;
  card:
    | { is: "kept"; updatedAt: string }
    | { is: "none" | "coming" | "failed" | "removing" | "gone" };
};

/** Null without a watch. */
export async function watchNow(turn: string, on: ReadonlySet<SwitchName>): Promise<OnWatch | null> {
  const { isPaired, hasApp } = await phone.watch();
  if (!isPaired) return null;
  const { said, mayHave } = await readNote();
  const state = await stateNow(turn);
  const partOf = (isOn: boolean, isSent: boolean, isThere: boolean, mayBe: boolean) =>
    isOn ? (isSent && !isThere ? "coming" : null) : mayBe ? "still" : null;
  const card = (): OnWatch["card"] => {
    if (on.has("watchCard")) {
      if (said?.cardUpdatedAt) return { is: "kept", updatedAt: said.cardUpdatedAt };
      return { is: hasFailed || state?.card.is !== "keep" ? "failed" : "coming" };
    }
    return { is: mayHave.card ? "removing" : isGone ? "gone" : "none" };
  };
  return {
    hasApp,
    hasCode: said?.hasCode ?? null,
    face: partOf(on.has("watchFace"), !!state?.face, !!said?.hasFace, mayHave.face),
    doses: partOf(on.has("watchDoses"), !!state?.doses, !!said?.hasDoses, mayHave.doses),
    card: card(),
  };
}
