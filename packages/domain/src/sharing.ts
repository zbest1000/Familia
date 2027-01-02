// What a person lets their family see of their health records. By default nothing. The database
// decides: see the migration "family_sharing" in apps/api.

import { z } from "./zod.js";

import type { EmergencyView } from "./emergency.js";
import type { RecordMark } from "./health.js";

/**
 * The kinds of records that can be shared. The period calendar, a pregnancy, documents, health
 * questions and all else can't be, so they are not here, and the database refuses them.
 */
export const SHARED_KINDS = [
  "conditions",
  "medications",
  "allergies",
  "vaccines",
  "visits",
  "lab_results",
  "measurements",
  "check_ins",
  "emergency_card",
] as const;
export const SharedKind = z.enum(SHARED_KINDS);
export type SharedKind = z.infer<typeof SharedKind>;

/** The kinds that can have sensitive records. Those are shared one by one, never as a kind. */
export const KINDS_WITH_SENSITIVE = [
  "conditions",
  "medications",
  "allergies",
  "vaccines",
  "visits",
  "lab_results",
] as const satisfies readonly SharedKind[];
export const KindWithSensitive = z.enum(KINDS_WITH_SENSITIVE);
export type KindWithSensitive = z.infer<typeof KindWithSensitive>;

/** More sensitive records than anyone chooses one by one. */
export const MOST_SHARED_ITEMS = 200;

const kinds = z.array(SharedKind).max(SHARED_KINDS.length);

/** A sensitive record of the person who shares it. */
export const SharedItem = z.strictObject({ kind: KindWithSensitive, id: z.uuid() });
export type SharedItem = z.infer<typeof SharedItem>;

/** For everyone in a family that the person saw there. Without kinds, it ends. */
export const FamilySharingInput = z.strictObject({
  familyId: z.uuid(),
  kinds,
  /** Also what the person wrote: notes, and the reasons for a visit or a medication. */
  notes: z.boolean(),
  /** The members that the page showed. Someone who has joined since is not included. */
  people: z.array(z.uuid()).max(100),
});
export type FamilySharingInput = z.infer<typeof FamilySharingInput>;

export const PersonSharing = z.strictObject({
  kinds,
  notes: z.boolean(),
  items: z.array(SharedItem).max(MOST_SHARED_ITEMS),
});
export type PersonSharing = z.infer<typeof PersonSharing>;

/**
 * For one member. It counts instead of what is shared with a family, also if it is nothing.
 * Null: they get what is shared with the family again.
 */
export const PersonSharingInput = z.strictObject({
  userId: z.uuid(),
  setting: PersonSharing.nullable(),
});
export type PersonSharingInput = z.infer<typeof PersonSharingInput>;

/** One kind of one person: in the body of a request, so that no address says who or what. */
export const SharedKindOf = z.strictObject({ userId: z.uuid(), kind: SharedKind });
export type SharedKindOf = z.infer<typeof SharedKindOf>;

/** All that a person chose, for themselves alone. */
export type SharingChoices = {
  families: {
    familyId: string;
    kinds: SharedKind[];
    notes: boolean;
    /** The members whom it includes. */
    people: string[];
  }[];
  people: ({ userId: string } & PersonSharing)[];
};

/** One of the person's own sensitive records, to be chosen by itself. */
export type SensitiveToShare = {
  kind: KindWithSensitive;
  id: string;
  /** Of a visit: where it was, or with whom, if they said so. */
  name: string | null;
  /** Only of a visit. */
  visitType: string | null;
  /** As much as is known: "2019", "2019-06" or "2019-06-14". */
  date: string | null;
};

/** Someone looked. Without a name if the two are not connected any more. */
export type SharingView = {
  firstName: string | null;
  lastName: string | null;
  kind: SharedKind;
  viewedAt: string;
};

/** Someone who shares something with this person. */
export type SharedBy = {
  userId: string;
  firstName: string;
  lastName: string | null;
  kinds: SharedKind[];
};

/** Null also if the person who shares it left notes out. The reader isn't told which. */
type Notes = { notes: string | null };

/** What the reader must know before relying on it, such as that a doctor only suspects it. */
type Marks = { marks: RecordMark[] };
type NotesAndMarks = Notes & Marks;
type Marked<T> = (T & Marks)[];

/** What a reader gets of each kind. No IDs, no documents. Dates as in `SensitiveToShare`. */
export type SharedRecords = {
  conditions: NotesAndMarks & {
    name: string;
    status: string;
    severity: string | null;
    since: string | null;
  };
  medications: NotesAndMarks & {
    name: string;
    status: string;
    doseText: string | null;
    doseValue: number | null;
    doseUnit: string | null;
    route: string | null;
    frequency: string | null;
    since: string | null;
    reason: string | null;
  };
  allergies: NotesAndMarks & {
    name: string;
    status: string;
    reaction: string | null;
    severity: string | null;
  };
  vaccines: NotesAndMarks & { name: string; date: string | null };
  visits: NotesAndMarks & {
    type: string;
    status: string;
    date: string | null;
    provider: string | null;
    facility: string | null;
    reason: string | null;
  };
  lab_results: NotesAndMarks & {
    name: string;
    status: string;
    value: string | null;
    unit: string | null;
    referenceRange: string | null;
    flag: string | null;
    panel: string | null;
    date: string | null;
  };
  measurements: NotesAndMarks & {
    kind: string;
    value: number;
    secondValue: number | null;
    unit: string;
    date: string;
  };
  check_ins: Notes & {
    at: string;
    physical: number | null;
    mental: number | null;
    energy: number | null;
    pain: number | null;
    symptoms: string[];
  };
  emergency_card: Pick<EmergencyView, "bloodType" | "contacts"> & {
    [K in "allergies" | "medications" | "conditions"]: Marked<
      Omit<EmergencyView[K][number], "fromClinician">
    >;
  };
};

export type SharedContents = {
  [K in SharedKind]: {
    kind: K;
    records: SharedRecords[K][];
    /** There are older ones that are not here. */
    more: boolean;
  };
}[SharedKind];

/** What a person chose for one member, and what of it counts for them. */
export type EffectiveSharing = {
  from: "person" | "family" | "nothing";
  kinds: SharedKind[];
  /** Kinds of which only single sensitive records were chosen. */
  someOf: SharedKind[];
  /**
   * The kinds that they see with notes. Two families can differ, so it may be only some. Never
   * the emergency card, which has none.
   */
  notesOf: SharedKind[];
};

/** Whether notes go along with all of it, with some or with none. */
export function notesIn({
  kinds,
  someOf,
  notesOf,
}: Pick<EffectiveSharing, "kinds" | "someOf" | "notesOf">): "all" | "some" | "none" {
  if (notesOf.length === 0) return "none";
  const canHave = [...kinds, ...someOf].filter((kind) => kind !== "emergency_card");
  return canHave.every((kind) => notesOf.includes(kind)) ? "all" : "some";
}

const inOrder = (chosen: readonly SharedKind[]): SharedKind[] =>
  SHARED_KINDS.filter((kind) => chosen.includes(kind));
const withNotes = (chosen: readonly SharedKind[]): SharedKind[] =>
  inOrder(chosen).filter((kind) => kind !== "emergency_card");

/**
 * What one member can see, in the words of the person's own choices. The same rule as
 * app.sharing_between() in the database, which is the one that decides. A choice for the member
 * counts instead of all others, also if it is empty. Otherwise it is everything from the
 * families that include them.
 */
export function sharedWith(userId: string, choices: SharingChoices): EffectiveSharing {
  const personal = choices.people.find((one) => one.userId === userId);
  if (personal) {
    const some = personal.items.map(({ kind }) => kind);
    return {
      from: "person",
      kinds: inOrder(personal.kinds),
      someOf: inOrder(some).filter((kind) => !personal.kinds.includes(kind)),
      notesOf: personal.notes ? withNotes([...personal.kinds, ...some]) : [],
    };
  }
  const families = choices.families.filter(({ people }) => people.includes(userId));
  const all = families.flatMap((family) => family.kinds);
  return {
    from: all.length > 0 ? "family" : "nothing",
    kinds: inOrder(all),
    someOf: [],
    notesOf: withNotes(families.flatMap((family) => (family.notes ? family.kinds : []))),
  };
}

const sameOnes = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((one) => b.includes(one));

/** Whether a family still gets the same as what was on the screen, and the same people are included. */
export const isSameChoice = (shown: FamilyChoice, now: FamilyChoice | undefined): boolean =>
  now !== undefined &&
  shown.notes === now.notes &&
  sameOnes(shown.kinds, now.kinds) &&
  sameOnes(shown.people, now.people);
type FamilyChoice = SharingChoices["families"][number];

/** The members of a family whom the choice for it doesn't include: they came, or came back. */
export const notIncluded = <T extends { userId: string }>(
  members: readonly T[],
  choice: { people: string[] } | undefined,
): T[] => (choice ? members.filter(({ userId }) => !choice.people.includes(userId)) : []);
