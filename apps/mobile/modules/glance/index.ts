// What JavaScript can do with the part of the app that is written in Swift and Kotlin: the files for
// widgets and Siri, and the way to the watch. See section 8.6 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md. The iPhone's is in the folder ios. On
// Android it is in the folder android, and only has `drawAgainAt` and `takeAddress`: there `canKeep` is
// false, and nothing else here does anything. A test has it as tests/glance-module.ts.

import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/** "forWatch": the last state for the watch. What of it has no news stays in the next one. */
export type Kept = "glance" | "waiting" | "doses" | "whose" | "settled" | "forWatch";
/**
 * What was pressed on the watch or said to Siri, something the watch says, or something of the phone
 * itself. "opened": one of the three addresses, from a shortcut. Only the newest one is kept until
 * somebody listens, and it is given once. "watchChanged": another watch, or our app was put on it or
 * removed. "cardFailed": iOS could not bring the card to the watch.
 */
export type GlanceEvent =
  | "action"
  | "fromWatch"
  | "opened"
  | "unlocked"
  | "zoneChanged"
  | "watchChanged"
  | "cardFailed";

/** What each of them fails with, as `code`. */
export type Why = "locked" | "noRoom" | "noWatch" | "notHere" | "failed";

/**
 * What came from the watch or Siri. `id` is the name of its file, so that one whose content nobody
 * can read can be removed too. `triedAt`: when it was first sent.
 */
export type KeptAction = { id: string; json: string; triedAt: string | null };

export type Watch = { isPaired: boolean; hasApp: boolean; id: string | null };

/** The same by name in Swift and Kotlin. On Android only the last two functions are there. */
export type Native = {
  read(what: Kept): Promise<string | null>;
  write(what: Kept, json: string): Promise<void>;
  remove(what: Kept): Promise<void>;
  actions(): Promise<KeptAction[]>;
  noteTry(id: string): Promise<void>;
  removeAction(id: string): Promise<void>;
  tell(id: string, went: string): Promise<void>;
  reloadWidgets(): Promise<void>;
  zone(): string | null;
  isUnlocked(): Promise<boolean>;
  /** Asks iOS for time, and gives what `endTime` needs to say that the job is done. */
  beginTime(): Promise<number>;
  endTime(id: number): Promise<void>;
  /** `id`: which watch it is, a name without a meaning. Null without our app on it. */
  watch(): Promise<Watch>;
  sendToWatch(state: string): Promise<void>;
  sendCard(card: string | null): Promise<void>;
  /** In milliseconds. */
  drawAgainAt(when: number | null): Promise<void>;
  /** Not in a build from before it was made, which can still get newer JavaScript. */
  takeAddress?(): Promise<string | null>;
  addListener(
    event: GlanceEvent,
    hear: (said: { json: string | null }) => void,
  ): { remove: () => void };
};

const native = requireOptionalNativeModule<Native>("FamiliaGlance");
const iPhone = Platform.OS === "ios" ? native : null;

/** False on Android and in a build without the module. */
export const canKeep: boolean = iPhone !== null;

async function here(): Promise<Native> {
  if (iPhone) return iPhone;
  const why: Why = "notHere";
  throw Object.assign(new Error("This build has no module for widgets"), { code: why });
}

// iPhone only. Without the module, each of these fails with "notHere".

/** Null if it isn't there. It fails if it can't be read. */
export const read = async (what: Kept): Promise<string | null> => (await here()).read(what);
/** Whole or not at all. */
export const write = async (what: Kept, json: string): Promise<void> =>
  (await here()).write(what, json);
export const remove = async (what: Kept): Promise<void> => (await here()).remove(what);
/** What came from the watch and Siri and isn't settled. */
export const actions = async (): Promise<KeptAction[]> => (await here()).actions();
export const noteTry = async (id: string): Promise<void> => (await here()).noteTry(id);
export const removeAction = async (id: string): Promise<void> => (await here()).removeAction(id);
/** Tells a shortcut that is waiting for this action. */
export const tell = async (id: string, went: string): Promise<void> =>
  (await here()).tell(id, went);
export const reloadWidgets = async (): Promise<void> => (await here()).reloadWidgets();
export const isUnlocked = async (): Promise<boolean> => (await here()).isUnlocked();

/**
 * What iOS calls the time zone here. The widgets, the watch and Siri compare it with the one in their
 * file, and some places have two names, such as Asia/Kolkata and Asia/Calcutta. Null without the module.
 */
export const zone = (): string | null => iPhone?.zone() ?? null;

/** Asks iOS for time to finish `job` if the app goes to the back. */
export async function withTime<T>(job: () => Promise<T>): Promise<T> {
  const phone = await here();
  const id = await phone.beginTime();
  try {
    return await job();
  } finally {
    // It is only about time: what the job did counts all the same.
    await phone.endTime(id).catch(() => undefined);
  }
}

export const watch = async (): Promise<Watch> => (await here()).watch();
/** On both ways that iOS has, since a closed watch app is not surely woken. Fails without one. */
export const sendToWatch = async (state: string): Promise<void> =>
  (await here()).sendToWatch(state);
/** The card as a file. Null cancels one that is on its way. */
export const sendCard = async (card: string | null): Promise<void> => (await here()).sendCard(card);

/** Gives what stops it. Without the module nothing is ever heard. */
export function on(event: GlanceEvent, hear: (json: string | null) => void): () => void {
  const listener = iPhone?.addListener(event, ({ json }) => hear(json));
  return () => listener?.remove();
}

/** Android only: when the widgets change next. Elsewhere it does nothing. */
export async function drawAgainAt(when: Date | null): Promise<void> {
  if (Platform.OS === "android") await native?.drawAgainAt(when && when.getTime());
}

/**
 * Android only: the address that the app was opened with, if nobody has taken it yet. Undefined if
 * there is nobody to ask: on an iPhone, and in a build without the module or from before this was in it.
 */
export const takeAddress: () => Promise<string | null> | undefined = () =>
  Platform.OS === "android" ? native?.takeAddress?.() : undefined;
