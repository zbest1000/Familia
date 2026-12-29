// Visit shares: what a person lets a doctor see for a short time, without an account, and what
// the doctor writes back. Nothing a doctor writes is a record until the person says so.

import { Iso8601, Uuid } from "./common.js";
import { Allergy, Encounter, VisitTimePrecision } from "./health.js";
import { canBeSeen, hasHiddenCharacters, TEXT_LIMITS } from "./limits.js";
import { MeasuringDay, TypedReading } from "./measurement.js";
import { PacketItemKind, PacketSection } from "./packet.js";
import { z } from "./zod.js";

/** What can be shown: the parts of the PDF for a doctor, and four that the PDF doesn't have. */
export const DoctorShareSection = z.enum([
  ...PacketSection.exclude(["notes"]).options,
  "labResults",
  "measurements",
  /** Counts and quotes of the last days, and never the check-ins themselves. */
  "checkIns",
  /** Only the pregnancy check-ins that the person marked for their doctor. */
  "pregnancy",
  /** On everything above but `checkIns`. The last, because it is about all of them. */
  "notes",
]);
export type DoctorShareSection = z.infer<typeof DoctorShareSection>;

export const DoctorShareItemKind = z.enum([...PacketItemKind.options, "labResult"]);
export type DoctorShareItemKind = z.infer<typeof DoctorShareItemKind>;

/** A sensitive record or answer. `id` as in `DoctorShareItem`. */
export const DoctorShareItemRef = z.strictObject({
  kind: DoctorShareItemKind,
  id: z.string().min(1).max(80),
});
export type DoctorShareItemRef = z.infer<typeof DoctorShareItemRef>;

/** A sensitive one to choose, with what the doctor would read. */
export type DoctorShareItem = DoctorShareItemRef & {
  /** Without this part it isn't shown, also if it is chosen. Null: it has none. */
  section: DoctorShareSection | null;
  name: string;
  details: string[];
  notes: string;
};

export type DoctorShareChoices = {
  items: DoctorShareItem[];
  /** There are records that nobody has checked yet. They are never shown. */
  hasUnchecked: boolean;
};

/** How long a share can last, in hours. */
export const DOCTOR_SHARE_HOURS = { least: 1, usual: 24, most: 7 * 24 } as const;
/** Those that the form offers. */
export const DOCTOR_SHARE_TIMES = [2, 24, 72, 168] as const;
/** Shares of one person that work at the same time. */
export const MOST_OPEN_DOCTOR_SHARES = 5;
/** Wrong codes in a row, after which a share opens no more. */
export const MOST_WRONG_DOCTOR_CODES = 5;
/** What one share can bring, so that nobody can fill up somebody's inbox. */
export const MOST_DOCTOR_NOTES = 60;
/** What can be sent at once. */
export const MOST_DOCTOR_NOTES_AT_ONCE = 20;
/** The days that the summary of check-ins is about. */
export const DOCTOR_CHECK_IN_DAYS = 30;
/** The newest ones. */
export const MOST_DOCTOR_MEASUREMENTS = 100;

export const DoctorShareInput = z.strictObject({
  sections: z
    .array(DoctorShareSection)
    .min(1)
    .max(50)
    // In the order above, however they were chosen.
    .transform((sections) => DoctorShareSection.options.filter((one) => sections.includes(one))),
  includeSensitive: z.array(DoctorShareItemRef).max(500).default([]),
  hours: z
    .int()
    .min(DOCTOR_SHARE_HOURS.least)
    .max(DOCTOR_SHARE_HOURS.most)
    .default(DOCTOR_SHARE_HOURS.usual),
});
export type DoctorShareInput = z.input<typeof DoctorShareInput>;

/** `locked`: somebody with the link typed too many wrong codes. */
export type DoctorShareState = "open" | "expired" | "ended" | "locked";

type ShareRow = { expiresAt: Date; endedAt: Date | null; wrongCodes: number };

/** The same rule as app.doctor_share_of() in the database, which decides. */
export function doctorShareState(share: ShareRow, now: Date): DoctorShareState {
  if (share.endedAt) return "ended";
  if (share.wrongCodes >= MOST_WRONG_DOCTOR_CODES) return "locked";
  return share.expiresAt <= now ? "expired" : "open";
}

export type DoctorShare = {
  id: string;
  sections: DoctorShareSection[];
  /** How many sensitive ones were chosen. Never which. */
  sensitive: number;
  state: DoctorShareState;
  createdAt: string;
  expiresAt: string;
  openings: number;
  lastOpenedAt: string | null;
};
export type DoctorShares = {
  /** The newest first. */
  shares: DoctorShare[];
  /** How many things a doctor wrote that the person hasn't looked at yet. */
  waiting: number;
};
/** What the person hands over. The code goes by another way than the link: they say it. */
export type DoctorShareSecret = { url: string; code: string };

const CODE_LENGTH = 6;
/** What someone typed, who may group the digits or type them with a space. */
export const plainDoctorCode = (typed: string): string => typed.replace(/[\s-]/g, "");
export const DoctorCode = z.string().regex(/^[0-9]{6}$/);
/** In two groups, which are easier to say and to type. */
export const doctorCodeInWords = (code: string): string =>
  `${code.slice(0, CODE_LENGTH / 2)} ${code.slice(CODE_LENGTH / 2)}`;

// ─── What the doctor sees ─────────────────────────────────────────────────

export type DoctorViewEntry = { name: string; details: string[]; marks: string[]; notes: string };
export type DoctorViewBlock =
  | { type: "statement" | "text"; text: string }
  | { type: "list"; entries: DoctorViewEntry[] };
export type DoctorViewSection = { title: string; blocks: DoctorViewBlock[] };
/** In words and without IDs. Dates are as in the person's country. */
export type DoctorView = {
  name: string;
  dateOfBirth: string | null;
  madeOn: string;
  isIncomplete: boolean;
  /** Until when it can be opened. */
  openUntil: string;
  /** For how long from now, so that the clock of the doctor's computer doesn't matter. */
  openForMs: number;
  sections: DoctorViewSection[];
};

// ─── What the doctor writes ───────────────────────────────────────────────

const needed = (most: number) =>
  z.string().trim().min(1).max(most).refine(canBeSeen, "write something that can be seen");
const maybe = (most: number) =>
  z
    .string()
    .trim()
    .max(most)
    .nullable()
    .default(null)
    .transform((text) => text || null);
const notes = maybe(TEXT_LIMITS.recordNote);

export const DoctorNoteKind = z.enum([
  "note",
  "condition",
  "medication",
  "allergy",
  "measurement",
  "appointment",
]);
export type DoctorNoteKind = z.infer<typeof DoctorNoteKind>;

/** Text for the person, or something that they can add to their records. */
export const DoctorNoteInput = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("note"), text: needed(TEXT_LIMITS.recordNote) }),
  z.strictObject({
    kind: z.literal("condition"),
    name: needed(TEXT_LIMITS.conditionName),
    notes,
  }),
  z.strictObject({
    kind: z.literal("medication"),
    name: needed(TEXT_LIMITS.medicationName),
    doseText: maybe(TEXT_LIMITS.dose),
    frequencyText: maybe(TEXT_LIMITS.frequency),
    reason: maybe(TEXT_LIMITS.medicationReason),
    notes,
  }),
  z.strictObject({
    kind: z.literal("allergy"),
    allergen: needed(TEXT_LIMITS.allergen),
    allergyType: Allergy.shape.allergyType,
    reaction: maybe(TEXT_LIMITS.reaction),
    severity: Allergy.shape.severity.default(null),
    notes,
  }),
  z.strictObject({
    kind: z.literal("measurement"),
    reading: TypedReading,
    measuredOn: MeasuringDay,
    notes,
  }),
  z.strictObject({
    kind: z.literal("appointment"),
    visitType: Encounter.shape.type,
    /** As the clock there shows it, with its offset. As in a visit. */
    startTime: Iso8601,
    startTimePrecision: VisitTimePrecision,
    facilityName: maybe(TEXT_LIMITS.visitFacility),
    reason: maybe(TEXT_LIMITS.visitReason),
    notes,
  }),
]);
export type DoctorNoteInput = z.input<typeof DoctorNoteInput>;
export type DoctorNoteContent = z.output<typeof DoctorNoteInput>;

export const DoctorNotes = z.strictObject({
  /** Whatever they type. We don't check it, and say so wherever it is shown. */
  doctorName: needed(TEXT_LIMITS.personName).refine(
    (name) => !hasHiddenCharacters(name),
    "has characters that nobody can see",
  ),
  items: z.array(DoctorNoteInput).min(1).max(MOST_DOCTOR_NOTES_AT_ONCE),
  /** Sent again with the same one, it is saved only once. */
  draftId: Uuid,
});
export type DoctorNotes = z.input<typeof DoctorNotes>;

/** `kept`: a text that they keep. `added`: it is a record now, and only the record says what. */
export const DoctorNoteState = z.enum(["waiting", "kept", "added"]);
export type DoctorNoteState = z.infer<typeof DoctorNoteState>;

/** What came in, as its person sees it. */
export type DoctorNote = {
  id: string;
  doctorName: string;
  kind: DoctorNoteKind;
  state: DoctorNoteState;
  /** Null once it is a record. */
  content: DoctorNoteContent | null;
  recordId: string | null;
  createdAt: string;
};
