// What a list and the page of a record say about it at a glance: one tag at most, one line, and
// what to know before relying on it. The rest is in the facts below.

import { t, type CopyKey } from "@familia/copy";
import {
  isBefore,
  isVisitOver,
  partOf,
  todayHere,
  visitTimeOf,
  type PartialDate,
  type RecordKind,
} from "@familia/domain";
import {
  inWords,
  label,
  marksOf,
  RECORD_FIELDS,
  rowsOf,
  summaryOf,
  textOf,
  valueOf,
  type Row,
  type SavedRecord,
} from "@familia/records";

import { inOneLine } from "../lib/one-line";

import type { TagLook } from "../ui";

type About = {
  tag: { text: string; look: TagLook } | undefined;
  /** How it is now, such as "Resolved". Null if the heading of its part says it, or the tag. */
  state: string | null;
  /** What else to know, and where it is from. That they added it themselves is true for nearly all. */
  marks: string[];
  /** A doctor ruled it out, or it is a mistake. That comes before all else about it. */
  isDenied: boolean;
};

/** The marks are written for the middle of a sentence, and here each stands for itself. */
const alone = (mark: string): string => mark.charAt(0).toUpperCase() + mark.slice(1);

const SEVERE: Record<string, CopyKey> = {
  severe: "field.severity.severe",
  anaphylaxis: "phone.rec.lifeThreatening",
};
/** Then nothing else about it counts, so it has no tag. */
const DENIED: CopyKey[] = ["record.refuted", "record.enteredInError"];

export function aboutOf(kind: RecordKind, record: SavedRecord, { onItsPage = false } = {}): About {
  const marks = marksOf(kind, record, { onItsPage }).filter(
    (mark) => mark !== t("en", "record.reportedByYou"),
  );
  const isDenied = DENIED.some((denied) => marks.includes(t("en", denied)));
  const planned = t("en", "record.status.planned");
  if (kind === "visits" && marks.includes(planned)) {
    return {
      tag: { text: t("en", "phone.rec.planned"), look: "quiet" },
      state: null,
      marks: marks.filter((mark) => mark !== planned).map(alone),
      isDenied,
    };
  }
  // The marks have it only where there is something to say about it.
  const status = t("en", `record.status.${record.status}` as CopyKey);
  const state = marks.find((mark) => mark === status);
  const severe = kind === "allergies" && !isDenied && SEVERE[textOf(record, "severity")];
  return {
    tag: severe ? { text: t("en", severe), look: "severe" } : undefined,
    state: state === undefined ? null : alone(state),
    marks: marks.filter((mark) => mark !== state).map(alone),
    isDenied,
  };
}

/** So many letters have room in one line. With more, the marks have a line of their own. */
const FITS = 36;
/** A longer reason for a visit goes on only on its page. */
const MOST_OF_REASON = 80;

/**
 * Its state is never alone in a line, and never where a long text is cut. It stands right behind how
 * severe it is. The dose of a medication and how often it is taken belong together, so there it comes
 * after both. If what it stands behind is too long for one line, it comes first.
 */
function withState(kind: RecordKind, known: string[], state: string | null): string[] {
  if (state === null) return known;
  const before = kind === "conditions" || kind === "allergies" ? known.slice(0, 1) : known;
  const isShort = inOneLine([...before, state]).length <= FITS;
  return isShort ? [...before, state, ...known.slice(before.length)] : [state, ...known];
}

/**
 * Below its name in a list. Nothing cuts off its state or the marks: they are in the first line, or
 * in one of their own. With large text everything is in a line of its own, because a dot would be
 * lost there.
 */
export function noteOf(
  kind: RecordKind,
  record: SavedRecord,
  { tag, state, marks, isDenied }: About,
  locale: string,
  { isLarge = false } = {},
): string | string[] | undefined {
  // The day of a visit is what they look for, so its reason is not in the same line.
  if (kind === "visits") {
    const [time = "", reason = ""] = visitOf(record, locale);
    const when = isLarge ? [time, state ?? ""] : [inOneLine(withState(kind, [time], state))];
    const visit = [...when, reason];
    const below = isLarge ? marks : [inOneLine(marks)];
    return linesOf(isDenied ? [...below, ...visit] : [...visit, ...below]);
  }
  const words = summaryOf(kind, record, locale);
  // How severe an allergy is comes first there, and the tag says it.
  const known = withState(kind, kind === "allergies" && tag ? words.slice(1) : words, state);
  const all = isDenied ? [...marks, ...known] : [...known, ...marks];
  if (isLarge) return linesOf(all);
  if (!isDenied && inOneLine(all).length <= FITS) return inOneLine(all) || undefined;
  if (marks.length === 0) return inOneLine(known);
  const lines = [inOneLine(known), inOneLine(marks)];
  return linesOf(isDenied ? lines.reverse() : lines);
}

function linesOf(lines: string[]): string[] | undefined {
  const said = [...new Set(lines.filter(Boolean))];
  return said.length > 0 ? said : undefined;
}

function visitOf(record: SavedRecord, locale: string): string[] {
  const start = RECORD_FIELDS.visits.find(({ name }) => name === "startTime");
  const reason = textOf(record, "reason").trim().replace(/\s+/g, " ");
  const isLong = reason.length > MOST_OF_REASON;
  const short = reason.slice(0, MOST_OF_REASON).replace(/\s+\S*$/, "");
  return [(start && inWords(start, record, locale)) ?? "", isLong ? `${short}…` : reason];
}

/** What stands below its name on its page. */
const LINES: Record<RecordKind, string[]> = {
  conditions: ["severity"],
  medications: ["doseText", "frequencyText"],
  // The tag says how severe it is, and "Mild" alone could be the reaction.
  allergies: [],
  vaccines: ["administeredAt"],
  visits: ["startTime"],
  results: ["takenOn"],
};

/** First what one shows a doctor. All other kinds have the order of their form. */
const FIRST: Partial<Record<RecordKind, string[]>> = {
  allergies: [
    "field.reaction",
    "field.severity",
    "field.firstObserved",
    "field.conditionStatus",
    "field.allergyType",
  ],
};

/** One line for its page, and all else that is known. Nothing that was changed is only in the line. */
export function factsOf(
  kind: RecordKind,
  record: SavedRecord,
  locale: string,
): { line: string; rows: Row[] } {
  // eslint-disable-next-line security/detect-object-injection -- one of six names
  const [fields, names, first] = [RECORD_FIELDS[kind], LINES[kind], FIRST[kind] ?? []];
  const rows = [...rowsOf(kind, record, locale)].sort(
    (a, b) => placeIn(first, a) - placeIn(first, b),
  );
  const said = names.flatMap((name) => {
    const field = fields.find((one) => one.name === name);
    // "Not sure" says nothing without its question.
    const words = field && textOf(record, name) !== "unknown" && inWords(field, record, locale);
    return words ? [{ label: field.label, words }] : [];
  });
  const { tag } = aboutOf(kind, record);
  const isSaid = ({ label, value }: Row) =>
    said.some((one) => one.label === label) || (label === "field.severity" && value === tag?.text);
  return {
    line: inOneLine(said.map(({ words }) => words)),
    rows: rows
      .filter((row) => row.original !== undefined || !isSaid(row))
      .map((row) => ({ ...withoutExample(row), label: nameOfFact(kind, record, row.label) })),
  };
}

function placeIn(first: string[], { label }: Row): number {
  const at = first.indexOf(label);
  return at < 0 ? first.length : at;
}

/** "Something around you, such as pollen" helps to choose. For wasps it would be wrong. */
function withoutExample(row: Row): Row {
  if (row.label !== "field.allergyType") return row;
  const short = (words: string | null) =>
    words === t("en", "field.allergyType.environment") ? t("en", "phone.rec.fact.around") : words;
  const { value, original } = row;
  return {
    ...row,
    value: short(value),
    ...(original !== undefined && { original: short(original) }),
  };
}

/**
 * The form asks "When you stopped, or will stop". Only the status says that they have stopped: a
 * day that is over may only have been planned. If it isn't known which, the words of the form stay.
 */
function nameOfFact(kind: RecordKind, record: SavedRecord, label: CopyKey): CopyKey {
  if (kind === "medications" && label === "field.stopDate") {
    const day = (valueOf(record, "stopDate") as PartialDate | null | undefined)?.value;
    const isToCome = day !== undefined && isBefore(todayHere(), day);
    const hasEnded = ["completed", "stopped"].includes(record.status);
    if (hasEnded) return isToCome ? label : "phone.rec.fact.stopped";
    return isToCome ? "phone.rec.fact.willStop" : label;
  }
  if (kind === "vaccines" && label === "field.administeredAt") {
    return record.status === "completed" ? "phone.rec.fact.had" : label;
  }
  return kind === "visits" ? nameOfVisitFact(record, label) : label;
}

function nameOfVisitFact(record: SavedRecord, label: CopyKey): CopyKey {
  const isComing = record.status === "planned" && !isVisitOver(visitTimeOf(record, "startTime"));
  const hasBegun = ["finished", "arrived", "triaged", "in_progress", "on_leave"].includes(
    record.status,
  );
  if (label === "field.visitReason") {
    return isComing
      ? "phone.rec.fact.whyGoing"
      : hasBegun
        ? "phone.rec.fact.whyWent"
        : "phone.rec.fact.why";
  }
  if (label === "field.providerName") {
    return isComing ? "phone.rec.fact.seeing" : hasBegun ? label : "phone.rec.fact.who";
  }
  if (label === "field.startTime") {
    return isComing ? "phone.rec.fact.is" : hasBegun ? "phone.rec.fact.began" : label;
  }
  return label;
}

/**
 * What the part with the current ones is called. One in remission is there too, so that nobody
 * overlooks it, and then "Now" alone would be wrong. A covered one is not the reason: the title
 * would say something about it.
 */
export function currentTitle(kind: RecordKind, open: readonly SavedRecord[]): CopyKey {
  const isInRemission = ({ status }: SavedRecord) => status === "in_remission";
  if (
    kind === "conditions" &&
    open.some((one) => partOf(kind, one) === "current" && isInRemission(one))
  ) {
    return "phone.rec.nowOrRemission";
  }
  return label(kind, "current");
}

/** Whether a result is a number, such as "5.1", "<0.5" or "120/80", and not words. */
export const isNumber = (value: string): boolean => /^[<>≤≥~=±+\-\s]*\d[\d.,:/\s-]*$/.test(value);
