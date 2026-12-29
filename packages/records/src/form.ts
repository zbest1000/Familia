// The form for a record: what stands in it, what is wrong with it, and what is sent.

import { doseOf, t } from "@familia/copy";
import {
  canBeSeen,
  type DateParts,
  isBefore,
  isSensitive,
  NO_DATE,
  type PartialDate,
  partsOfDate,
  partsOfTime,
  partsOnClock,
  problemOfParts,
  type RecordKind,
  saidIn,
  sensitiveWords,
  timeOf,
  todayHere,
  toPartialDate,
  toVisitTime,
  visitTimeOf,
  writtenParts,
} from "@familia/domain";

import { RECORD_FIELDS } from "./fields.js";
import { type SavedRecord, textOf, valueOf } from "./kinds.js";

import type { CopyKey } from "@familia/copy";

/** Why a form was not sent. `id` is the field, and of a date also the part of it, as "onset-year". */
export type FieldProblem = { id: string; message: string };

/** What to say about a text that the API would refuse, or null. It counts what is left after trimming. */
export function problemOfText({
  label,
  value,
  limit,
  needed,
}: {
  /** What the field is called. "(optional)" is not part of it. */
  label: string;
  value: string;
  /** From TEXT_LIMITS. */
  limit: number;
  /** What to say if there is nothing in it that can be seen. */
  needed?: string | undefined;
}): string | null {
  if (needed && !canBeSeen(value)) return needed;
  const { length } = value.trim();
  if (length <= limit) return null;
  return t("en", "form.tooLong", { label: label.replace(/ \(.*\)$/, ""), limit, length });
}

export type Form = {
  /** Texts and choices by the name of their field. Empty is "not said". */
  texts: Record<string, string>;
  dates: Record<string, DateParts>;
  sensitive: boolean;
  /** They have used the switch, so the word list has nothing more to say. */
  chosen: boolean;
};

const read = (from: object, name: string): string => String(Reflect.get(from, name) ?? "");
export const textIn = (form: Form, name: string): string => read(form.texts, name);
export const dateIn = (form: Form, name: string): DateParts =>
  (Reflect.get(form.dates, name) as DateParts | undefined) ?? NO_DATE;

/** The dose without how it is taken, which has a field of its own. */
export const doseIn = (record: object): string =>
  doseOf({
    doseText: textOf(record, "doseText") || null,
    doseValue: valueOf(record, "doseValue") as number | null,
    doseUnit: textOf(record, "doseUnit") || null,
    route: null,
  }) ?? "";

/** The form as it is before they type. For a new record, `record` is null. */
export function formOf(kind: RecordKind, record: SavedRecord | null): Form {
  const texts: [string, string][] = [];
  const dates: [string, DateParts][] = [];
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  for (const { type, name } of RECORD_FIELDS[kind]) {
    if (type === "date") {
      dates.push([name, partsOfDate(record ? (valueOf(record, name) as PartialDate) : null)]);
    } else if (type === "time") {
      dates.push([name, partsOfTime(record && visitTimeOf(record, name))]);
    } else {
      const saved = !record ? "" : name === "doseText" ? doseIn(record) : textOf(record, name);
      // The API can't say whether nobody said it or they weren't sure.
      const isUnsaid = saved === "unknown" && (type === "status" || name === "setting");
      texts.push([name, isUnsaid ? "" : saved]);
    }
  }
  return {
    texts: Object.fromEntries(texts),
    dates: Object.fromEntries(dates),
    sensitive: record !== null && isSensitive(record),
    chosen: false,
  };
}

/** The form with its times as the clock in the person's country says them. */
export const onClock = (form: Form, hasHalves: boolean): Form => ({
  ...form,
  dates: Object.fromEntries(
    Object.entries(form.dates).map(([name, parts]) => [name, partsOnClock(parts, hasHalves)]),
  ),
});

/** Each on its own, or the last word of one and the first of the next would make a third. */
const wordsIn = (form: Form): string[] =>
  sensitiveWords(...Object.values(form.texts).map((text) => text.replaceAll("_", " ")));

/**
 * Whether the switch is on, and whether the word list turned it on. The list speaks up only
 * about words that are new: in a saved record, the person has seen the switch with the old ones.
 */
export function switchOf(form: Form, saved: Form): { on: boolean; suggested: boolean } {
  if (form.chosen || form.sensitive) return { on: form.sensitive, suggested: false };
  const old = new Set(wordsIn(saved));
  const suggested = wordsIn(form).some((word) => !old.has(word));
  return { on: suggested, suggested };
}

/** The names of the fields that stand differently in the two. */
export function changedNames(kind: RecordKind, form: Form, saved: Form): string[] {
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  return RECORD_FIELDS[kind]
    .map(({ name }) => name)
    .filter(
      (name) =>
        textIn(form, name).trim() !== textIn(saved, name).trim() ||
        saidIn(dateIn(form, name)) !== saidIn(dateIn(saved, name)),
    );
}

/** Whether saving `form` would change nothing in `saved`. */
export const saysTheSame = (kind: RecordKind, form: Form, saved: Form): boolean =>
  changedNames(kind, form, saved).length === 0 && switchOf(form, saved).on === saved.sensitive;

/** What they changed since `base`, put into what the record says now. */
export function carryOver(kind: RecordKind, form: Form, base: Form, now: Form): Form {
  const changed = new Set(changedNames(kind, form, base));
  const pick = <T>(mine: Record<string, T>, theirs: Record<string, T>): Record<string, T> => ({
    ...theirs,
    ...Object.fromEntries(Object.entries(mine).filter(([name]) => changed.has(name))),
  });
  const isSwitched = form.chosen && form.sensitive !== base.sensitive;
  return {
    texts: pick(form.texts, now.texts),
    dates: pick(form.dates, now.dates),
    sensitive: isSwitched ? form.sensitive : now.sensitive,
    chosen: form.chosen,
  };
}

/**
 * What was changed here and also there, to something else. `now` is what the record says, and
 * `base` is what both began with.
 */
export function clashesOf(kind: RecordKind, form: Form, base: Form, now: Form): string[] {
  const [here, there] = [changedNames(kind, form, base), changedNames(kind, now, base)];
  return changedNames(kind, form, now).filter(
    (name) => here.includes(name) && there.includes(name),
  );
}

/** `form` with one of its fields as it is in `other`. */
export const withFieldOf = (form: Form, other: Form, name: string): Form => ({
  ...form,
  texts: { ...form.texts, ...(name in other.texts && { [name]: textIn(other, name) }) },
  dates: { ...form.dates, ...(name in other.dates && { [name]: dateIn(other, name) }) },
});

/** The first thing that the API would refuse, or that can't be meant. */
export function problemOf(kind: RecordKind, form: Form, saved: Form): FieldProblem | null {
  const changed = new Set(changedNames(kind, form, saved));
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  for (const field of RECORD_FIELDS[kind]) {
    const { type, name } = field;
    if (type === "date" || type === "time") {
      const found = changed.has(name) && problemOfParts(dateIn(form, name));
      if (found) return { id: `${name}-${found.part}`, message: t("en", found.message) };
    } else if (type === "text") {
      const { label, limit, needed } = field;
      const message = problemOfText({
        label: t("en", label),
        value: textIn(form, name),
        // What came from elsewhere can be longer, and must not stop another change.
        limit: changed.has(name) ? limit : Infinity,
        needed: needed && t("en", needed),
      });
      if (message) return { id: name, message };
    } else if (type === "choice" && field.needed && !textIn(form, name)) {
      return { id: name, message: t("en", field.needed) };
    }
  }
  return problemOfDates(kind, form, changed);
}

/** Which of its fields say when it began and ended, and which statuses say that it goes on. */
const SPANS: Partial<Record<RecordKind, { start: string; end: string; over: string[] }>> = {
  conditions: { start: "onset", end: "resolved", over: ["resolved"] },
  medications: { start: "startDate", end: "stopDate", over: ["completed", "stopped"] },
  visits: { start: "startTime", end: "endTime", over: [] },
};

/** Only about what is new: a source may have said what doesn't fit together. */
function problemOfDates(kind: RecordKind, form: Form, changed: Set<string>): FieldProblem | null {
  const today = todayHere();
  const known = (name: string) => writtenParts(dateIn(form, name));
  const status = textIn(form, "status");
  const at = (name: string, message: CopyKey, part: "year" | "hour" = "year") => ({
    id: `${name}-${part}`,
    message: t("en", message),
  });
  const isToCome = (name: string) => known(name) !== "" && isBefore(today, known(name));

  if (kind === "conditions" && changed.has("onset") && isToCome("onset")) {
    return at("onset", "date.future");
  }
  if (kind === "allergies" && changed.has("firstObserved") && isToCome("firstObserved")) {
    return at("firstObserved", "date.future");
  }
  if (kind === "results" && changed.has("takenOn") && isToCome("takenOn")) {
    return at("takenOn", "date.future");
  }
  if (kind === "vaccines" && status === "completed" && isToCome("administeredAt")) {
    if (changed.has("administeredAt") || changed.has("status")) {
      return at("administeredAt", "date.notOverYet");
    }
  }

  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const span = SPANS[kind];
  if (!span || !known(span.end)) return null;
  if (changed.has(span.start) || changed.has(span.end)) {
    const [start, end] = [dateIn(form, span.start), dateIn(form, span.end)];
    const isSameDay = start.day !== "" && known(span.start) === known(span.end);
    const [from, to] = [timeOf(start), timeOf(end)];
    const isEarlier = isSameDay && from !== null && to !== null && to < from;
    if (known(span.start) && isBefore(known(span.end), known(span.start))) {
      return at(span.end, "date.beforeStart");
    }
    // The day is right then, and the time isn't.
    if (isEarlier) return at(span.end, "date.beforeStart", "hour");
  }
  // The API would take such an end away without a word, or put today in its place.
  if (changed.has("status") || changed.has(span.end)) {
    if (kind !== "visits" && status === "active" && isBefore(known(span.end), today)) {
      return at(span.end, "date.overButCurrent");
    }
    if (span.over.includes(status) && isToCome(span.end)) {
      return at(span.end, "date.notOverYet");
    }
  }
  return null;
}

/**
 * What to send: for a new record all that was said, and for a saved one what was changed.
 * And always the switch, because the person has seen it.
 */
export function toSend(
  kind: RecordKind,
  form: Form,
  record: SavedRecord | null,
): Record<string, unknown> {
  const saved = formOf(kind, record);
  const changed = new Set(changedNames(kind, form, saved));
  const { on } = switchOf(form, saved);
  const fields: Record<string, unknown> = { sensitivity: on ? "sensitive" : "standard" };
  const put = (more: object) => Object.assign(fields, more);
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  for (const { type, name } of RECORD_FIELDS[kind]) {
    if (type === "status" && !record) put({ status: textIn(form, name) || "unknown" });
    if (!changed.has(name)) continue;
    if (type === "date") put({ [name]: toPartialDate(dateIn(form, name)) });
    else if (type === "time") {
      const visit = toVisitTime(dateIn(form, name), record && visitTimeOf(record, name));
      put({ [name]: visit?.time ?? null, ...(visit && { [`${name}Precision`]: visit.precision }) });
    } else {
      const text = textIn(form, name).trim();
      if (type === "status") put({ status: text || "unknown" });
      else put({ [name]: text || null });
      // The number and unit of a source belong to the dose that they took away.
      if (name === "doseText" && !text) put({ doseValue: null, doseUnit: null });
    }
  }
  return fields;
}

/** What was typed, and into what. */
export type RecordDraft = {
  form: Form;
  /** The form as it was before, so that it is known what they changed. */
  base: Form;
  /** `updatedAt` of the record that it began with. */
  since: string | null;
  /**
   * The names of fields that were changed here and also somewhere else, of which they haven't
   * chosen yet which one to keep. `form` has theirs.
   */
  clashes?: string[];
};

/** A draft together with what the record says now, if that is something else than before. */
export function catchUp(
  kind: RecordKind,
  draft: RecordDraft,
  record: { updatedAt: string } | null,
  saved: Form,
): { form: Form; clashes: string[] } {
  const { form, base, since, clashes = [] } = draft;
  if (!record || since === record.updatedAt) {
    // Also if they typed the same as is there by now.
    const differs = changedNames(kind, form, saved);
    return { form, clashes: clashes.filter((name) => differs.includes(name)) };
  }
  const merged = carryOver(kind, form, base, saved);
  const differs = changedNames(kind, merged, saved);
  const all = new Set([...clashes, ...clashesOf(kind, form, base, saved)]);
  return { form: merged, clashes: differs.filter((name) => all.has(name)) };
}

/** What a form of each kind says that it needs. */
export const NEEDED: Record<RecordKind, CopyKey> = {
  conditions: "form.onlyName",
  medications: "form.onlyName",
  allergies: "form.onlyNameAndType",
  vaccines: "form.onlyName",
  visits: "form.onlyType",
  results: "form.oneTest",
};
