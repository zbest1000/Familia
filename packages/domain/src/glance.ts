import { addDays, isTimeZone } from "./days.js";
import { dayOfDose, DoseState, DoseTime } from "./medication-day.js";
import { z } from "./zod.js";

// What the phone app saves for its widgets, the watch and Siri. See section 4 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.
//
// Other people see these surfaces. So there is no field for the name of a medicine, a condition, a
// doctor, the person, or their account: what has no field can't be shown by mistake. The only
// exceptions are allergies, after their own switch, and the card that they keep on their watch.
//
// Swift has the same types by hand, and is tested with the same files: fixtures/glance. A field that
// nobody knows is a fault, and whoever reads it shows nothing. So a new field needs a new `v`.

export const MOST_GLANCE_TIMES = 60;
/** How long a dose time or a count is shown without news from the API. */
export const GLANCE_FRESH_HOURS = 24;
/** How long allergies are, always with their date. */
export const GLANCE_ALLERGY_DAYS = 30;
/** For how long a dose time is "now". */
export const NOW_MINUTES = 60;
/** A clock that is further behind than this was set back, so nobody knows how old a file is. */
const MOST_BEHIND_MINUTES = 5;

const MINUTE = 60_000;

const Version = z.literal(1);
const Moment = z.iso.datetime();
const Count = z.int().min(0);
const Zone = z.string().refine(isTimeZone, "not a time zone");

const head = {
  v: Version,
  /** Random, one for each sign-in. Not the ID of the person. */
  turn: z.uuid(),
  /** When the API was last asked with success. */
  writtenAt: Moment,
  /** After it, no dose time or count is shown. */
  freshUntil: Moment,
  /** The one of the phone then. In another one, no dose time or count is shown. */
  timeZone: Zone,
};
export const GlanceHead = z.strictObject(head);
export type GlanceHead = z.infer<typeof GlanceHead>;

/** `open`: how many are not marked. One that was skipped is marked. */
export const GlanceTime = z
  .strictObject({ at: DoseTime, all: Count, open: Count })
  .refine(({ all, open }) => open <= all, "more are open than there are");
export type GlanceTime = z.infer<typeof GlanceTime>;

/** What is still open from yesterday, and all of today, tomorrow and the day after. */
const times = {
  /** Whether any medicine has dose times. */
  hasTimes: z.boolean(),
  times: z.array(GlanceTime).max(MOST_GLANCE_TIMES),
};
export const GlanceTimes = z.strictObject(times);
export type GlanceTimes = z.infer<typeof GlanceTimes>;

/** What the widgets read. A part is only there while its switch is on. */
export const Glance = z.strictObject({
  ...head,
  nextDose: GlanceTimes.optional(),
  /** The last one, if it was today. */
  checkIn: z.strictObject({ savedAt: DoseTime.nullable() }).optional(),
  /** Only if there is a card. */
  allergies: z
    .strictObject({
      /** Null if one is sensitive or not simply "active": then only the count is shown. */
      names: z.array(z.string()).nullable(),
      count: Count,
      /** "28 December 2026" and "28 Dec 2026" */
      updatedInWords: z.string(),
      updatedShort: z.string(),
      /** After it, nothing of this is shown. */
      until: Moment,
    })
    .refine(({ names, count }) => !names || names.length === count, "a list that is cut off")
    .optional(),
});
export type Glance = z.infer<typeof Glance>;

/** iPhone: the times with something that isn't saved yet, from a watch or Siri. */
export const GlanceWaiting = z.strictObject({
  v: Version,
  turn: z.uuid(),
  times: z.array(z.strictObject({ at: DoseTime, actionId: z.uuid() })),
});
export type GlanceWaiting = z.infer<typeof GlanceWaiting>;

/** Doses that can be marked, on the watch or with Siri. */
export const GlanceDoses = z.strictObject({
  ...head,
  hasTimes: z.boolean(),
  times: z
    .array(
      z
        .strictObject({
          at: DoseTime,
          all: Count,
          /** The medicines with an open dose at this time. The IDs say nothing without the account. */
          open: z.array(z.uuid()),
          /** What the marked ones say. "mixed" if they differ, null if none is marked. */
          said: z.enum(["taken", "skipped", "mixed"]).nullable(),
        })
        .refine(({ all, open }) => open.length <= all, "more are open than there are"),
    )
    .max(MOST_GLANCE_TIMES),
});
export type GlanceDoses = z.infer<typeof GlanceDoses>;

/**
 * iPhone: for whom an action is taken. `owner` is the same whenever the same person signs in on this
 * phone: a hash of their ID with something random that never leaves the phone.
 */
export const GlanceWhose = z.strictObject({ v: Version, turn: z.uuid(), owner: z.string().min(1) });
export type GlanceWhose = z.infer<typeof GlanceWhose>;

/**
 * Something that was pressed on the watch, or said to Siri. The phone app sends it to the API, which
 * remembers its ID. `n` counts up on the device that made it, and the order goes by that.
 */
const action = {
  v: Version,
  id: z.uuid(),
  /** See `GlanceWhose`. */
  owner: z.string().min(1),
  from: z.enum(["watch", "siri"]),
  n: Count,
  tappedAt: Moment,
  /** Where the device was then. */
  timeZone: Zone,
};
export const GlanceAction = z.discriminatedUnion("is", [
  z.strictObject({
    ...action,
    is: z.literal("mark"),
    at: DoseTime,
    medicationIds: z.array(z.uuid()).min(1),
    state: DoseState,
  }),
  /** `of`: the ID of a mark from the same watch. */
  z.strictObject({ ...action, is: z.literal("undo"), of: z.uuid() }),
  z
    .strictObject({
      ...action,
      is: z.literal("checkIn"),
      pain: z.int().min(0).max(10).optional(),
      mental: z.int().min(1).max(10).optional(),
      energy: z.int().min(1).max(10).optional(),
    })
    .refine(
      ({ pain, mental, energy }) => [pain, mental, energy].some((one) => one !== undefined),
      "nothing is answered",
    ),
]);
export type GlanceAction = z.infer<typeof GlanceAction>;

/** What became of an action. "partly": some doses of it are saved and others are not. */
export const Went = z.enum(["saved", "already", "partly", "refused", "unknown"]);
export type Went = z.infer<typeof Went>;

/** Of one action. `canUndo`: it saved something that its undo can still take back. */
const settledAction = { id: z.uuid(), went: Went, canUndo: z.boolean() };

/** How long a result is kept. Longer than an action can be sent, so a second copy gets the same. */
export const SETTLED_DAYS = 8;
/** An older action isn't sent any more. */
export const ACTION_DAYS = 7;

/**
 * iPhone: what became of the actions. An ID that is in `settled` gets its result again, and no new
 * file. It belongs to a person and not to a sign-in, as the actions do.
 */
export const GlanceSettled = z.strictObject({
  v: Version,
  /** See `GlanceWhose`. */
  owner: z.string().min(1),
  settled: z.array(z.strictObject({ ...settledAction, at: Moment })),
  /** What the phone app still has to say, until the person closes it. */
  toSay: z.array(
    z.strictObject({
      /** The name of the file of the action. */
      id: z.string().min(1),
      is: z.enum(["mark", "undo", "checkIn"]),
      went: Went.exclude(["saved"]),
      /** The dose time of a mark, if it could be read. */
      at: DoseTime.nullable(),
    }),
  ),
});
export type GlanceSettled = z.infer<typeof GlanceSettled>;

/** All that the watch gets, except the card itself. A newer one takes the place of all of it. */
export const ForWatch = z.strictObject({
  v: Version,
  /** Goes up with each one, also after a sign-out. The watch ignores one that is not newer. */
  n: Count,
  /** Null: nobody is signed in. Then doses, face and card go. */
  turn: z.uuid().nullable(),
  owner: z.string().min(1).nullable(),
  /** After "Sign out": the actions on the watch go too. */
  dropActions: z.boolean(),
  doses: GlanceDoses.nullable(),
  face: z.strictObject({ ...head, ...times }).nullable(),
  /** "none": there is no card at all. "remove": it is not wanted here. Both delete it. */
  card: z.discriminatedUnion("is", [
    z.strictObject({ is: z.literal("keep"), updatedAt: Moment }),
    z.strictObject({ is: z.literal("none") }),
    z.strictObject({ is: z.literal("remove") }),
  ]),
  /** Each stays until the watch no longer has it in `open`, at most 8 days. */
  settled: z.array(z.strictObject(settledAction)),
});
export type ForWatch = z.infer<typeof ForWatch>;

/** The card in words that the phone app has made, so that Swift decides nothing about health. */
export const WatchCard = z.strictObject({
  updatedAt: Moment,
  updatedInWords: z.string(),
  /** Or "No name on this card". */
  name: z.string(),
  bornInWords: z.string().nullable(),
  emergency: z
    .strictObject({ number: z.string(), countryInWords: z.string(), isReviewed: z.boolean() })
    .nullable(),
  parts: z.array(
    z.strictObject({
      title: z.string(),
      /** What to say if there are no rows. */
      none: z.string().nullable(),
      rows: z.array(
        z.strictObject({
          text: z.string(),
          severe: z.string().nullable(),
          note: z.string().nullable(),
        }),
      ),
    }),
  ),
  bloodType: z.string().nullable(),
  contacts: z.array(
    z.strictObject({ name: z.string(), note: z.string().nullable(), phone: z.string() }),
  ),
});
export type WatchCard = z.infer<typeof WatchCard>;

/** Sent apart from the state. The watch keeps it only if its state says "keep". */
export const CardFile = z.strictObject({ v: Version, turn: z.uuid(), card: WatchCard });
export type CardFile = z.infer<typeof CardFile>;

/** What the watch tells the phone, so that the app only says that something is gone once it is. */
export const FromWatch = z.strictObject({
  v: Version,
  /** The `n` of the state that it has. */
  n: Count,
  hasDoses: z.boolean(),
  hasFace: z.boolean(),
  cardUpdatedAt: Moment.nullable(),
  /** Whether the watch has a passcode. Null if the system doesn't say. */
  hasCode: z.boolean().nullable(),
  /** The actions that it has no result for. */
  open: z.array(z.uuid()),
});
export type FromWatch = z.infer<typeof FromWatch>;

/** Null for a file that isn't there, is broken, or is of another version. Nobody guesses. */
export function readGlanceFile<T>(schema: z.ZodType<T>, text: string | null): T | null {
  try {
    return schema.safeParse(JSON.parse(text ?? "null")).data ?? null;
  } catch {
    return null;
  }
}

/** Whether dose times and counts may still be shown, here and now. If not, they are gone. */
export function isUpToDate(
  { writtenAt, freshUntil, timeZone }: Pick<GlanceHead, "writtenAt" | "freshUntil" | "timeZone">,
  now: Date,
  zoneHere: string,
): boolean {
  return (
    zoneHere === timeZone &&
    now.getTime() <= Date.parse(freshUntil) &&
    now.getTime() >= Date.parse(writtenAt) - MOST_BEHIND_MINUTES * MINUTE
  );
}

export type ShownDose = {
  is: "now" | "next" | "tomorrow" | "nothing";
  /** Null for "nothing". `isWaiting`: something is on its way for it, so it is not for sure. */
  time: (GlanceTime & { isWaiting: boolean }) | null;
  /** How many doses of today are open besides, whose time has come. Never call them late. */
  still: number;
  /** How many other times wait to be saved. They are neither open nor marked. */
  waiting: number;
  today: { all: number; marked: number };
};

const minutesBetween = (from: string, to: string) =>
  (Date.parse(`${to}:00.000Z`) - Date.parse(`${from}:00.000Z`)) / MINUTE;

/**
 * The one dose time that a widget or a watch face shows. `now` is what the clock shows there, and
 * `waiting` are the times of `GlanceWaiting`. Look at `isUpToDate` first.
 */
export function shownDose(
  times: readonly GlanceTime[],
  now: string,
  waiting: readonly string[] = [],
): ShownDose {
  const today = dayOfDose(now);
  const tomorrow = addDays(today, 1);
  const inOrder = [...times].sort((a, b) => (a.at < b.at ? -1 : 1));
  const ofToday = inOrder.filter(({ at }) => dayOfDose(at) === today);
  const isNow = ({ at, open }: GlanceTime) =>
    open > 0 && at <= now && minutesBetween(at, now) < NOW_MINUTES;

  const find = (): [ShownDose["is"], GlanceTime | undefined] => {
    // Just after midnight that can be one of yesterday.
    const current = inOrder.find(isNow);
    if (current) return ["now", current];
    const next = ofToday.find(({ at, open }) => open > 0 && at > now);
    if (next) return ["next", next];
    const first = inOrder.find(({ at }) => dayOfDose(at) === tomorrow);
    return first ? ["tomorrow", first] : ["nothing", undefined];
  };
  const [is, shown] = find();

  const waits = ({ at }: GlanceTime) => waiting.includes(at);
  const others = ofToday.filter((one) => one !== shown && one.at <= now && !waits(one));
  const sum = (all: number[]) => all.reduce((total, one) => total + one, 0);
  return {
    is,
    time: shown ? { ...shown, isWaiting: waits(shown) } : null,
    still: sum(others.map(({ open }) => open)),
    waiting: new Set(waiting.filter((at) => at !== shown?.at)).size,
    today: {
      all: sum(ofToday.map(({ all }) => all)),
      marked: sum(ofToday.map(({ all, open }) => all - open)),
    },
  };
}
