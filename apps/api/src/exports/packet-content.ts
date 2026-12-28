// What is in the doctor packet, and in which order. A doctor may decide by it:
//
// - "Not recorded", "the patient doesn't know" and "the patient prefers not to say" are
//   different lines, and none of them can be read as "no".
// - What the person did not choose among their sensitive items leaves no trace: the packet is
//   the same as if it didn't exist, except that it says that it may not be complete. It says
//   the same for other reasons too, and never which one it was.

import { type CopyKey, t } from "@familia/copy";
import {
  isCurrent,
  isUncheckedSource,
  PACKET_SECTION_OF as SECTION_OF,
  PacketSection,
  SENSITIVE_ANSWERS,
} from "@familia/domain";

import {
  basicsText,
  cancerText,
  describeRecord,
  describeRelative,
  type Entry,
  geneText,
  type RecordKind,
  type Records,
  said,
  smokingText,
  withoutValue,
} from "./describe";
import { asWritten, type Printer, type Say, toPrintable } from "./printable";

import type { Dates } from "./packet-dates";
import type {
  AnswerKey,
  FamilyHistoryEntry,
  HealthAnswers,
  NoneStatement,
  PacketItem,
  PacketItemRef,
} from "@familia/domain";

/** All records of the person of the kinds that were asked for, also those not to print. */
export type RecordLists = { [K in RecordKind]?: Records[K][] };

export type Person = {
  firstName: string;
  lastName: string | null;
  dateOfBirth: Date | null;
  bloodType: string | null;
};

export type Stored = {
  person: Person;
  records: RecordLists;
  answers: HealthAnswers;
  familyHistory: FamilyHistoryEntry[];
};

export type Block =
  /** What the patient said instead of a list. */
  | { type: "statement"; text: string }
  | { type: "text"; text: string }
  | { type: "list"; entries: Entry[] };

export type Section = { title: string; blocks: Block[] };

export type Content = {
  /** Null if it has letters that the file can't show: then there is a line to write it on. */
  name: string | null;
  dateOfBirth: string | null;
  reason: string;
  madeOn: string;
  isIncomplete: boolean;
  withNotes: boolean;
  sections: Section[];
};

export const RECORD_KINDS = Object.keys(SECTION_OF) as RecordKind[];

const words = (key: CopyKey, vars?: Record<string, string | number>) => t("en", key, vars);

/** Nobody checked what was read from the document, so it may be wrong. */
export const isUnchecked = ({ source }: { source: string }) => isUncheckedSource(source);
const isMistake = (record: { status: string; verificationStatus?: string }) =>
  record.status === "entered_in_error" || record.verificationStatus === "entered_in_error";
/** Whether it can be in the packet at all. */
const canBePrinted = (record: Records[RecordKind]) => !isUnchecked(record) && !isMistake(record);
const isSensitive = ({ sensitivity }: { sensitivity: string }) => sensitivity !== "standard";

/** Null if it has letters that the file can't show. Refusing would ask for another name. */
export function printableName({ firstName, lastName }: Person): string | null {
  const names = [firstName, lastName].map((name) => toPrintable(name));
  // "[emoji]" is right in a note, and not in a name.
  const isRight = names.every(({ text, whole }) => whole && !text.includes(words("pdf.emoji")));
  return (isRight && names.flatMap(({ text }) => text || []).join(" ")) || null;
}

// ─── Sensitive items ──────────────────────────────────────────────────────

/** Another one after each change: nobody should print what they have not seen. */
const recordId = ({ id, updatedAt }: { id: string; updatedAt: string }) => `${id}@${updatedAt}`;
const answerId = (key: AnswerKey, { at }: { at: string }) => `${key}@${at}`;
/** The same for all versions of it. */
const withoutVersion = ({ kind, id }: PacketItemRef) => `${kind} ${idOf(id)}`;
/** The ID of the record itself. */
export const idOf = (id: string) => id.split("@")[0] ?? "";

type SensitiveAnswer = { id: string; section: PacketSection | null; name: string; text: string[] };

/**
 * The answers to offer. That someone would rather not talk about cancer in their family can
 * say something too, so that is one of them. The rest of the family history isn't.
 */
function sensitiveAnswers(
  { answers, familyHistory }: Pick<Stored, "answers" | "familyHistory">,
  say: Say,
  dates: Dates,
): SensitiveAnswer[] {
  const { hadCancer, riskGene, familyHistoryNone } = answers;
  const lines = ({ title, blocks }: Section, name: string) => [
    ...(title === name ? [] : [title]),
    ...blocks.flatMap((block) => (block.type === "list" ? [] : [block.text])),
  ];
  const items: SensitiveAnswer[] = [];
  if (hadCancer && SENSITIVE_ANSWERS.has("hadCancer")) {
    const name = words("pdf.hadCancer");
    const text = lines(cancerSection(hadCancer, say, dates), name);
    items.push({ id: answerId("hadCancer", hadCancer), section: null, name, text });
  }
  if (riskGene && SENSITIVE_ANSWERS.has("riskGene")) {
    const name = words("pdf.riskGene");
    const text = lines(geneSection(riskGene, say, dates), name);
    items.push({ id: answerId("riskGene", riskGene), section: null, name, text });
  }
  if (familyHistoryNone?.state === "declined") {
    const name = words(familyHistory.length > 0 ? "pdf.familyHistory.others" : "pdf.familyHistory");
    items.push({
      id: answerId("familyHistoryNone", familyHistoryNone),
      section: "familyHistory",
      name,
      text: [withoutValue(name, familyHistoryNone, dates) ?? ""],
    });
  }
  return items;
}

/** By kind, and then in the order in which they were added. */
export function sensitiveItems(stored: Stored, dates: Dates): PacketItem[] {
  const describe = <K extends RecordKind>(kind: K): PacketItem[] =>
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    ((stored.records[kind] ?? []) as Records[K][])
      .filter((record) => isSensitive(record) && canBePrinted(record))
      .sort((a, b) => compare(a.createdAt, b.createdAt) || compare(a.id, b.id))
      .map((record) => {
        const about = describeRecord(kind, record, { say: asWritten, dates, withNotes: true });
        const { name, details, marks, notes } = about;
        // eslint-disable-next-line security/detect-object-injection -- one of five names
        const section = SECTION_OF[kind];
        const text = { name, details: [...details, ...marks], notes };
        return { kind, id: recordId(record), section, ...text };
      });
  return [
    ...RECORD_KINDS.flatMap((kind) => describe(kind)),
    ...sensitiveAnswers(stored, asWritten, dates).map(({ text, ...item }) => ({
      kind: "answer" as const,
      ...item,
      details: text,
      notes: "",
    })),
  ];
}

/** Those of the chosen items that aren't there, or not any more. Never say which, or why. */
export function missingChoices(stored: Stored, chosen: PacketItemRef[], dates: Dates) {
  const answers = new Set(sensitiveAnswers(stored, asWritten, dates).map(({ id }) => id));
  const ids = new Map<string, Set<string>>(
    RECORD_KINDS.map((kind) => {
      // eslint-disable-next-line security/detect-object-injection -- one of five names
      const records: Records[RecordKind][] = stored.records[kind] ?? [];
      return [kind, new Set(records.filter(canBePrinted).map(recordId))];
    }),
  );
  return chosen.filter(({ kind, id }) => !(kind === "answer" ? answers : ids.get(kind))?.has(id));
}

/** By kind only. Nobody has checked what they say. */
export const uncheckedItems = ({ records }: Pick<Stored, "records">): PacketItemRef[] =>
  RECORD_KINDS.flatMap((kind) => {
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    const all: Records[RecordKind][] = records[kind] ?? [];
    return all
      .filter((record) => isUnchecked(record) && !isMistake(record))
      .map((record) => ({ kind, id: recordId(record) }));
  });

type Wish = { sections: PacketSection[]; chosen: PacketItemRef[]; dates: Dates };

/**
 * What isn't printed though its part is: sensitive and not chosen, or not checked. Something
 * withdrawn as a mistake isn't missing.
 */
function leftOutOf(stored: Stored, { sections, chosen, dates }: Wish): PacketItemRef[] {
  const isChosen = new Set(chosen.map(({ kind, id }) => `${kind} ${id}`));
  const records = RECORD_KINDS.flatMap((kind) => {
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    const section = SECTION_OF[kind];
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    const all: Records[RecordKind][] = stored.records[kind] ?? [];
    return (sections.includes(section) ? all : [])
      .filter((record) => !isMistake(record))
      .map((record) => ({
        ...{ kind, id: recordId(record) },
        canBeChosen: isSensitive(record) && !isUnchecked(record),
        isMissing: isSensitive(record) || isUnchecked(record),
      }))
      .filter((one) => one.isMissing && !(one.canBeChosen && isChosen.has(`${kind} ${one.id}`)));
  });
  const answers = sensitiveAnswers(stored, asWritten, dates)
    .filter(({ section }) => section === null || sections.includes(section))
    .map(({ id }) => ({ kind: "answer" as const, id }))
    .filter(({ id }) => !isChosen.has(`answer ${id}`));
  return [...records, ...answers];
}

/**
 * Whether the packet lacks exactly what the person was told. More would be missing without
 * their knowing, and less would print something that they believe is left out. That a hidden
 * item was changed makes no difference. Never say what differs.
 */
export function isAsTold(
  stored: Stored,
  wish: Wish,
  told: { leftOut: PacketItemRef[]; nameByHand: boolean },
): boolean {
  const known = new Set(told.leftOut.map(withoutVersion));
  const missing = new Set(leftOutOf(stored, wish).map(withoutVersion));
  return (
    known.size === missing.size &&
    [...missing].every((item) => known.has(item)) &&
    told.nameByHand === (printableName(stored.person) === null)
  );
}

// ─── The packet ───────────────────────────────────────────────────────────

export function contentOf(
  stored: Stored,
  options: {
    reason: string | undefined;
    sections: PacketSection[];
    chosen: PacketItemRef[];
    dates: Dates;
    printer: Printer;
    now: Date;
  },
): Content {
  const { person, answers } = stored;
  const { sections, chosen, dates, printer, now } = options;
  const wanted = new Set(sections);
  const isChosen = new Set(chosen.map(({ kind, id }) => `${kind} ${id}`));
  const reasonPlace = { kind: "reason", id: null, sensitive: false } as const;
  const reason = printer.at(reasonPlace)(options.reason, "reason");
  const isIncomplete =
    PacketSection.options.some((section) => !wanted.has(section)) ||
    leftOutOf(stored, { sections, chosen, dates }).length > 0;

  // A doctor counts it as a condition, now or before. Whether it is printed makes no difference,
  // and what then stands there is the same as beside a hidden condition.
  const { hadCancer, riskGene } = answers;
  const isCancerKnown = hadCancer?.state === "answered" && hadCancer.value.had;

  const lists = <K extends RecordKind>(kind: K) => {
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    const all = (stored.records[kind] ?? []) as Records[K][];
    const shown = all.filter(
      (record) =>
        canBePrinted(record) &&
        (!isSensitive(record) || isChosen.has(`${kind} ${recordId(record)}`)),
    );
    const describe = (records: Records[K][]) =>
      records.map((record) => {
        const say = printer.at({ kind, id: record.id, sensitive: isSensitive(record) });
        return describeRecord(kind, record, { say, dates, withNotes: wanted.has("notes") });
      });
    const inPart = (part: Part) =>
      describe(
        sorted(
          kind,
          shown.filter((record) => partOf(kind, record, dates, now) === part),
          part,
        ),
      );
    return {
      current: inPart("current"),
      unsure: inPart("unsure"),
      past: inPart("past"),
      /** Also hidden ones. The statement that there are none would be wrong beside them. */
      endsNone: all.some((record) => isCurrent(record)) || (kind === "condition" && isCancerKnown),
    };
  };

  const first: Section[] = [];
  const last: Section[] = [];
  const addList = (kind: RecordKind, statement?: NoneStatement): void => {
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    const section = SECTION_OF[kind] as keyof typeof PAST;
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    const title = words(`pdf.${section}`);
    if (!wanted.has(section)) return void first.push(leftOut(title));
    const { current, unsure, past, endsNone } = lists(kind);
    // eslint-disable-next-line security/detect-object-injection -- one of our own keys
    const answer = statement && !endsNone ? answers[statement] : undefined;
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    if (past.length > 0) last.push(listed(words(PAST[section]), past));
    const hasOthers = unsure.length > 0 || past.length > 0;
    if (current.length > 0) {
      first.push(listed(kind === "encounter" ? words("pdf.coming.visits") : title, current));
      // Past visits are what this list is for, and need no "nothing now".
    } else if (!(kind === "encounter" && hasOthers)) {
      first.push(emptyList(kind, title, statement, answer, hasOthers, dates));
    }
    if (unsure.length > 0) {
      const isVisit = kind === "encounter";
      first.push(listed(words(isVisit ? "pdf.unsure.visits" : "pdf.unsure.vaccines"), unsure));
    }
  };

  addList("allergy", "noAllergies");
  addList("medication", "noMedications");
  addList("condition", "noConditions");

  const answerPlace = printer.at({ kind: "answer", id: null, sensitive: true });
  if (hadCancer && isChosen.has(`answer ${answerId("hadCancer", hadCancer)}`)) {
    first.push(cancerSection(hadCancer, answerPlace, dates));
  }
  if (riskGene && isChosen.has(`answer ${answerId("riskGene", riskGene)}`)) {
    first.push(geneSection(riskGene, answerPlace, dates));
  }

  first.push(
    wanted.has("smoking") ? smokingSection(answers.smoking, dates) : leftOut(words("pdf.smoking")),
    wanted.has("familyHistory")
      ? familySection(stored, isChosen, dates)
      : leftOut(words("pdf.familyHistory")),
    wanted.has("basics") ? basicsSection(stored, printer, dates) : leftOut(words("pdf.basics")),
  );

  addList("immunization");
  addList("encounter");

  return {
    name: printableName(person),
    dateOfBirth: person.dateOfBirth && dates.birth(person.dateOfBirth),
    reason,
    madeOn: dates.madeOn(now),
    isIncomplete,
    withNotes: wanted.has("notes"),
    sections: [...first, ...last],
  };
}

const PAST = {
  allergies: "pdf.past.allergies",
  medications: "pdf.past.medications",
  conditions: "pdf.past.conditions",
  vaccines: "pdf.past.vaccines",
  visits: "pdf.past.visits",
} as const;

const NONE_TEXT = {
  noAllergies: "pdf.none.noAllergies",
  noMedications: "pdf.none.noMedications",
  noConditions: "pdf.none.noConditions",
  familyHistoryNone: "pdf.none.familyHistoryNone",
} as const satisfies Record<NoneStatement, CopyKey>;

/** Beside a statement that there are none, so that nobody stops reading there. */
const PAST_BELOW = {
  allergy: "pdf.pastBelow.allergies",
  medication: "pdf.pastBelow.medications",
  condition: "pdf.pastBelow.conditions",
} as const satisfies Partial<Record<RecordKind, CopyKey>>;

const listed = (title: string, entries: Entry[]): Section => ({
  title,
  blocks: [{ type: "list", entries }],
});
const leftOut = (what: string): Section => ({
  title: words("pdf.leftOut", { what }),
  blocks: [{ type: "text", text: words("pdf.leftOut.about") }],
});

/** What stands where nothing is listed as current. */
function emptyList(
  kind: RecordKind,
  what: string,
  statement: NoneStatement | undefined,
  answer: HealthAnswers[NoneStatement],
  hasPast: boolean,
  dates: Dates,
): Section {
  if (statement && answer?.state === "answered") {
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    const text = said(words(NONE_TEXT[statement]), answer.at, dates);
    const blocks: Block[] = [{ type: "statement", text }];
    // Only of what is printed. A past one that is left out may not even be hinted at.
    if (hasPast && kind in PAST_BELOW) {
      blocks.push({ type: "text", text: words(PAST_BELOW[kind as keyof typeof PAST_BELOW]) });
    }
    return { title: what, blocks };
  }
  const nothingNow =
    kind === "immunization" ? words("pdf.nothingNow.vaccines") : words("pdf.nothingNow", { what });
  const title = !answer && hasPast ? nothingNow : (withoutValue(what, answer, dates) ?? what);
  return { title, blocks: [{ type: "text", text: words("pdf.notRecorded.about") }] };
}

/** An answer: its statement, and then its details. Without a value, all of it is the title. */
function answerSection(
  what: string,
  answer: { state: string; at: string } | undefined,
  text: () => { statement: string; details: string[] },
  dates: Dates,
): Section {
  const title = withoutValue(what, answer, dates);
  if (title !== null) return { title, blocks: [] };
  const { statement, details } = text();
  return {
    title: what,
    blocks: [
      { type: "statement", text: statement },
      ...(details.length > 0 ? [{ type: "text" as const, text: details.join(" · ") }] : []),
    ],
  };
}

type Given<K extends AnswerKey> = Extract<HealthAnswers[K], { state: "answered" }>;

const smokingSection = (answer: HealthAnswers["smoking"], dates: Dates) =>
  answerSection(
    words("pdf.smoking"),
    answer,
    () => smokingText(answer as Given<"smoking">, dates),
    dates,
  );
const cancerSection = (answer: HealthAnswers["hadCancer"], say: Say, dates: Dates) =>
  answerSection(
    words("pdf.hadCancer"),
    answer,
    () => cancerText(answer as Given<"hadCancer">, say, dates),
    dates,
  );
const geneSection = (answer: HealthAnswers["riskGene"], say: Say, dates: Dates) =>
  answerSection(
    words("pdf.riskGene"),
    answer,
    () => geneText(answer as Given<"riskGene">, say, dates),
    dates,
  );

function familySection(
  { answers, familyHistory }: Stored,
  isChosen: Set<string>,
  dates: Dates,
): Section {
  const what = words("pdf.familyHistory");
  const about: Block = { type: "text", text: words("pdf.familyHistory.about") };
  const given = answers.familyHistoryNone;
  // Declined and not chosen is the same as not answered.
  const isHidden =
    given?.state === "declined" && !isChosen.has(`answer ${answerId("familyHistoryNone", given)}`);
  const answer = isHidden ? undefined : given;

  if (familyHistory.length > 0) {
    const others = words("pdf.familyHistory.others");
    // "None" can't stand beside an entry. It is then as if nothing had been said of others.
    const ofOthers = answer?.state === "answered" ? undefined : answer;
    const text = withoutValue(others, ofOthers, dates) ?? "";
    const eachLine: Block = { type: "text", text: words("pdf.familyHistory.eachLine") };
    const list: Block = { type: "list", entries: familyHistory.map(describeRelative) };
    return { title: what, blocks: [about, eachLine, list, { type: "text", text }] };
  }
  if (answer?.state === "answered") {
    const text = said(words(NONE_TEXT.familyHistoryNone), answer.at, dates);
    return { title: what, blocks: [about, { type: "statement", text }] };
  }
  return {
    title: withoutValue(what, answer, dates) ?? what,
    blocks: [{ type: "text", text: words("pdf.notRecorded.about") }],
  };
}

function basicsSection({ person, answers }: Stored, printer: Printer, dates: Dates): Section {
  const say = printer.at({ kind: "answer", id: null, sensitive: false });
  const lines = basicsText(answers, say(person.bloodType, "bloodType"), dates);
  return {
    title: words("pdf.basics"),
    blocks: lines.flatMap(({ line, about }): Block[] => [
      { type: "text", text: line },
      ...(about ? [{ type: "text" as const, text: about }] : []),
    ]),
  };
}

// ─── Order ────────────────────────────────────────────────────────────────

type Part = "current" | "unsure" | "past";

/**
 * A status that nobody stated counts as current, and is marked: a doctor can then ask. But a
 * vaccine may not look as if it had been given, or a visit without a date as if it were still
 * to come, so those are apart, as in the app: see `partOf` in its `lib/records/kinds.ts`.
 */
function partOf(kind: RecordKind, record: Records[RecordKind], dates: Dates, now: Date): Part {
  const { status } = record;
  if (kind === "immunization") {
    return status === "unknown" ? "unsure" : status === "not_done" ? "past" : "current";
  }
  if ("startTimePrecision" in record) {
    if (status === "unknown" && !record.startTime) return "unsure";
    if (["planned", "unknown"].includes(status)) {
      const isOver = dates.isOver(record.startTime, record.startTimePrecision, now);
      return isOver ? "past" : "current";
    }
    const isOn = ["arrived", "triaged", "in_progress", "on_leave"].includes(status);
    return isOn ? "current" : "past";
  }
  return isCurrent(record) ? "current" : "past";
}

const DANGER = ["anaphylaxis", "severe", "unknown", null, "moderate", "mild"];
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const names = new Intl.Collator("en", { numeric: true });

/**
 * By what the reader sees, and never by when it was added or by what is sensitive: a chosen
 * item is then where any other would be. Allergies by danger, where not known is close to the
 * top. What has a date by it, the newest first, or what comes next first.
 */
function sorted<K extends RecordKind>(kind: K, records: Records[K][], part: Part): Records[K][] {
  const nameOf = (record: Records[RecordKind]) =>
    "allergen" in record ? record.allergen : "name" in record ? record.name : record.type;
  const danger = (record: Records[RecordKind]) =>
    "allergen" in record ? DANGER.indexOf(record.severity) : 0;
  const day = (record: Records[RecordKind]) => {
    if ("administeredAt" in record) return record.administeredAt?.value ?? "";
    return "startTime" in record && record.startTime
      ? new Date(record.startTime).toISOString()
      : "";
  };
  const direction = kind === "encounter" && part === "current" ? 1 : -1;
  return [...records].sort(
    (a, b) =>
      danger(a) - danger(b) ||
      direction * compare(day(a), day(b)) ||
      names.compare(nameOf(a), nameOf(b)) ||
      compare(a.id, b.id),
  );
}
