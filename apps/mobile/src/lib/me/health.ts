// The health questions on the phone: what stands in a form, what is wrong with it, what is sent,
// and the saved answers in words. Without any screen. Each question is saved by itself.
//
// An empty text is always "not answered". It is never the same as "I don't know" or "I'd rather
// not say", which someone chose.

import { t, type CopyKey } from "@familia/copy";
import {
  bmiOf,
  inUnit,
  MEASURE_LIMITS,
  NO_DATE,
  partsOfDate,
  problemOfParts,
  TEXT_LIMITS,
  toPartialDate,
  writtenParts,
  type AnswerKey,
  type DateParts,
  type HealthAnswers,
  type HealthAnswersInput,
  type MeasureUnit,
  type NoneStatement,
  type NoValue,
  type Organ,
} from "@familia/domain";

import { whyWrongText } from "./fields";

import type { Dates } from "./dates";
import type { HealthProfileChanges } from "@familia/sdk";

/** A detail that is typed. If `none` is not null, `text` is empty. */
export type Typed = { text: string; none: NoValue | null };

/** What stands in the form of one question. Each question uses only some of it. */
export type AnswerValues = {
  /** Null: not answered. "answered" for "I have none", and for a number or the organs. */
  choice: string | null;
  organs: Organ[];
  unit: MeasureUnit;
  /** The number, or the feet, and `b` the inches. */
  a: string;
  b: string;
  perDay: Typed;
  years: Typed;
  stopped: DateParts;
  stoppedDeclined: boolean;
  /** Kinds of cancer, one on each line, or the gene. */
  which: Typed;
};

export const ORGANS = ["cervix", "uterus", "ovaries", "breasts", "prostate"] as const;
/** As of today, the most that the API takes. */
const MOST = { perDay: 200, years: 100, cancers: 20 } as const;

const NOTHING: AnswerValues = {
  ...{ choice: null, organs: [], unit: "cm", a: "", b: "" },
  ...{ perDay: { text: "", none: null }, years: { text: "", none: null } },
  ...{ stopped: NO_DATE, stoppedDeclined: false, which: { text: "", none: null } },
};

const typedOf = (detail: number | NoValue | undefined): Typed =>
  typeof detail === "number"
    ? { text: String(detail), none: null }
    : { text: "", none: detail ?? null };

const isNoValue = (state: string | null): state is NoValue =>
  state === "unknown" || state === "declined";

// ─── Height and weight ──────────────────────────

const rounded = (value: number, decimals: number): number =>
  Number(`${Math.round(Number(`${Number(value.toPrecision(12))}e${decimals}`))}e-${decimals}`);
/** As it was typed, or with one decimal if it came from elsewhere with more than anyone types. */
const plain = (value: number): string =>
  String(rounded(value, 2) === value ? value : rounded(value, 1));

/** "70.5" inches as 5 feet and 10.5 inches. */
function feetOf(inches: number): { feet: string; inches: string } {
  const whole = Number(plain(inches));
  const feet = Math.floor(whole / 12);
  return { feet: String(feet), inches: plain(rounded(whole - feet * 12, 2)) };
}

const fieldsOf = (value: number, unit: MeasureUnit) => {
  if (unit !== "in") return { a: plain(value), b: "" };
  const { feet, inches } = feetOf(value);
  return { a: feet, b: inches };
};

/** Null if it is no number. People write a comma too. */
export function numberIn(text: string): number | null {
  const written = text.trim().replace(",", ".");
  const [whole = "", decimals = "0", ...more] = written.split(".");
  const isNumber = /^\d{1,5}$/.test(whole) && /^\d{1,2}$/.test(decimals) && more.length === 0;
  return isNumber ? Number(written) : null;
}

function measured({ unit, a, b }: AnswerValues): number | null {
  if (unit !== "in") return numberIn(a);
  const feet = a.trim() ? numberIn(a) : 0;
  const inches = b.trim() ? numberIn(b) : 0;
  if (feet === null || inches === null || !Number.isInteger(feet)) return null;
  return rounded(feet * 12 + inches, 2);
}

const isEmpty = ({ a, b }: AnswerValues) => !a.trim() && !b.trim();

/** The same height or weight in another unit, or the fields as they are if there is no number. */
export function inOtherUnit(values: AnswerValues, unit: MeasureUnit): Partial<AnswerValues> {
  const value = isEmpty(values) ? null : measured(values);
  if (value === null || values.unit === unit) return { unit };
  // One decimal is as much as anyone wants to read.
  const other = rounded(inUnit({ value, unit: values.unit } as never, unit as never), 1);
  return { unit, ...fieldsOf(other, unit) };
}

/** "180 cm" or "5 ft 11 in", as it was typed. */
export function measureInWords({ value, unit }: { value: number; unit: MeasureUnit }): string {
  if (unit === "in") return t("en", "health.height.inValue", feetOf(value));
  const key = unit === "cm" ? "height.cm" : unit === "kg" ? "weight.kg" : "weight.lb";
  return t("en", `health.${key}Value`, { value: plain(value) });
}

/** A number and its unit stay in one line. */
const inOnePiece = (words: string) => words.replace(/ /g, "\u00a0");

function whyWrongMeasure(values: AnswerValues): string | null {
  if (isEmpty(values)) return null;
  const { unit } = values;
  const value = measured(values);
  if (value === null) return t("en", "health.measure.number");
  // eslint-disable-next-line security/detect-object-injection -- one of four units
  const { min, max } = MEASURE_LIMITS[unit];
  if (value >= min && value <= max) return null;
  if (unit === "in") {
    const words = (inches: number) => inOnePiece(t("en", "health.height.inValue", feetOf(inches)));
    return t("en", "health.height.inRange", { min: words(min), max: words(max) });
  }
  const key = unit === "cm" ? "height.cm" : unit === "kg" ? "weight.kg" : "weight.lb";
  // "300 centimeters" too.
  return t("en", `health.${key}Range`, { min, max }).replace(` ${max} `, ` ${max}\u00a0`);
}

// ─── From and to the API ────────────────────────

/** What was saved, as the form of this question has it. */
export function answerValuesOf(
  key: AnswerKey,
  answers: HealthAnswers,
  units: "metric" | "imperial",
): AnswerValues {
  const usual = {
    ...NOTHING,
    unit:
      key === "weightKg" ? (units === "metric" ? "kg" : "lb") : units === "metric" ? "cm" : "in",
  } satisfies AnswerValues;
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const saved = answers[key];
  if (!saved) return usual;
  if (saved.state !== "answered") return { ...usual, choice: saved.state };
  switch (key) {
    case "sexAtBirth":
      return { ...usual, choice: String(answered(answers.sexAtBirth)) };
    case "organs":
      return { ...usual, choice: "answered", organs: answered(answers.organs) ?? [] };
    case "heightCm":
    case "weightKg": {
      const measure = key === "heightCm" ? answers.heightCm : answers.weightKg;
      if (measure?.state !== "answered") return usual;
      const { value, unit } = measure.typed;
      return { ...usual, choice: "answered", unit, ...fieldsOf(value, unit) };
    }
    case "smoking": {
      const value = answered(answers.smoking);
      const { status, perDay, years, stopped } = { ...value };
      return {
        ...usual,
        choice: status ?? null,
        perDay: typedOf(perDay),
        years: typedOf(years),
        stopped:
          typeof stopped === "object"
            ? partsOfDate(stopped)
            : { ...NO_DATE, unknown: stopped === "unknown" },
        stoppedDeclined: stopped === "declined",
      };
    }
    case "hadCancer": {
      const value = answered(answers.hadCancer);
      const which = value?.which;
      return {
        ...usual,
        choice: value?.had ? "yes" : "no",
        which: Array.isArray(which)
          ? { text: which.join("\n"), none: null }
          : { text: "", none: which ?? null },
      };
    }
    case "riskGene": {
      const value = answered(answers.riskGene);
      const which = value?.which;
      return {
        ...usual,
        choice: value?.has ? "yes" : "no",
        which:
          typeof which === "object"
            ? { text: which.name, none: null }
            : { text: "", none: which ?? null },
      };
    }
    default:
      return { ...usual, choice: "answered" };
  }
}

function answered<V>(answer: { state: "answered"; value: V } | { state: NoValue } | undefined) {
  return answer?.state === "answered" ? answer.value : undefined;
}

const detail = <T>({ text, none }: Typed, read: (text: string) => T): T | NoValue | undefined =>
  none ?? (text.trim() ? read(text.trim()) : undefined);

const withoutGaps = <T extends object>(parts: T) =>
  Object.fromEntries(Object.entries(parts).filter(([, value]) => value !== undefined));

const linesOf = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** One answer as the API takes it, or null for "not answered". */
export function toAnswer(key: AnswerKey, values: AnswerValues): object | null {
  const { choice, which } = values;
  if (isNoValue(choice)) return { state: choice };
  const says = (value: unknown) => ({ state: "answered", value });
  if (key === "heightCm" || key === "weightKg") {
    if (isEmpty(values)) return null;
    return { state: "answered", typed: { value: measured(values), unit: values.unit } };
  }
  if (choice === null) return null;
  switch (key) {
    case "sexAtBirth":
      return says(choice);
    case "organs":
      return says(values.organs);
    case "smoking": {
      if (choice === "never") return says({ status: choice });
      const { stopped, stoppedDeclined } = values;
      const date = stoppedDeclined
        ? "declined"
        : stopped.unknown
          ? "unknown"
          : (toPartialDate(stopped) ?? undefined);
      const parts = {
        perDay: detail(values.perDay, Number),
        years: detail(values.years, Number),
        stopped: choice === "former" ? date : undefined,
      };
      return says({ status: choice, ...withoutGaps(parts) });
    }
    case "hadCancer": {
      const had = choice === "yes";
      return says({ had, ...(had && withoutGaps({ which: detail(which, linesOf) })) });
    }
    case "riskGene": {
      const has = choice === "yes";
      return says({ has, ...(has && withoutGaps({ which: detail(which, (name) => ({ name })) })) });
    }
    default:
      return says(true);
  }
}

/**
 * The change of one question. With what this screen knows of it: if it was changed elsewhere,
 * nothing is saved, and they hear about it.
 */
export function healthChange(
  key: AnswerKey,
  values: AnswerValues,
  answers: HealthAnswers,
): HealthProfileChanges {
  const answer = toAnswer(key, values);
  return {
    ...(answer ? { answers: { [key]: answer } as HealthAnswersInput } : { clear: [key] }),
    since: { [key]: sinceOf(key, answers) },
  };
}

function sinceOf(key: AnswerKey, answers: HealthAnswers): string | null {
  // The account keeps no date for this one, so it is the answer itself.
  if (key === "sexAtBirth") {
    const { sexAtBirth } = answers;
    if (!sexAtBirth) return null;
    return sexAtBirth.state === "answered" ? sexAtBirth.value : sexAtBirth.state;
  }
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  return answers[key]?.at ?? null;
}

type Wrong = { field: keyof AnswerValues & string; message: string };

function whyWrongCount(field: "perDay" | "years", { text }: Typed): Wrong | null {
  if (!text.trim()) return null;
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  const max = MOST[field];
  const number = /^\d{1,4}$/.test(text.trim()) ? Number(text) : 0;
  const isRight = number >= 1 && number <= max;
  return isRight ? null : { field, message: t("en", "health.number.range", { min: 1, max }) };
}

/** The first thing that the API would refuse. `born`: "1985-05-01". */
export function checkAnswer(key: AnswerKey, values: AnswerValues, born: string): Wrong | null {
  const { choice, stopped, which } = values;
  if (isNoValue(choice)) return null;
  if (key === "heightCm" || key === "weightKg") {
    const message = whyWrongMeasure(values);
    return message ? { field: "a", message } : null;
  }
  if (key === "smoking" && (choice === "former" || choice === "current")) {
    const count = whyWrongCount("perDay", values.perDay) ?? whyWrongCount("years", values.years);
    if (count || choice === "current") return count;
    const date = problemOfParts(stopped);
    if (date) return { field: "stopped", message: t("en", date.message) };
    const known = writtenParts(stopped);
    // Only what can't be. What is unlikely is theirs to say.
    if (known && known < born.slice(0, known.length)) {
      return { field: "stopped", message: t("en", "health.smoking.stoppedImpossible") };
    }
  }
  if (key === "hadCancer" && choice === "yes") {
    const names = linesOf(which.text);
    const label = t("en", "health.cancer.which");
    const long = names.map((name) => whyWrongText(label, name, TEXT_LIMITS.cancerName));
    const message =
      names.length > MOST.cancers ? t("en", "phone.health.cancer.tooMany") : long.find(Boolean);
    if (message) return { field: "which", message };
  }
  if (key === "riskGene" && choice === "yes") {
    const label = t("en", "health.gene.which");
    const message = whyWrongText(label, which.text, TEXT_LIMITS.geneName);
    if (message) return { field: "which", message };
  }
  return null;
}

// ─── In words ───────────────────────────────────

/** `value` null: not answered. */
export type AnswerRow = { label: CopyKey; value: string | null; about?: string };

export const said = (state: NoValue) =>
  t("en", state === "unknown" ? "health.dontKnow" : "health.ratherNot");

/** What each statement says, as the person chose it. */
export const STATEMENTS: Record<NoneStatement, CopyKey> = {
  noAllergies: "health.allergies.none",
  noMedications: "health.medications.none",
  noConditions: "health.conditions.none",
  familyHistoryNone: "health.relatives.none",
};

export const QUESTIONS: Record<AnswerKey, CopyKey> = {
  sexAtBirth: "profile.sexAtBirth",
  organs: "health.organs",
  heightCm: "health.height",
  weightKg: "health.weight",
  noAllergies: "health.allergies.question",
  noMedications: "health.medications.question",
  noConditions: "health.conditions.question",
  smoking: "health.smoking.question",
  hadCancer: "health.cancer.question",
  riskGene: "health.gene.question",
  familyHistoryNone: "health.relatives.question",
};

/** What was answered to one question. Only smoking can have several rows. */
export function answerInWords(key: AnswerKey, answers: HealthAnswers, dates: Dates): AnswerRow[] {
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const [saved, label] = [answers[key], QUESTIONS[key]];
  if (!saved) return [{ label, value: null }];
  const about =
    "at" in saved
      ? // One from elsewhere can have only a day, which is the same everywhere.
        t("en", "health.answeredOn", {
          date: saved.at.length === 10 ? dates.date(saved.at) : dates.day(saved.at),
        })
      : undefined;
  const row = (value: string): AnswerRow => ({ label, value, ...(about && { about }) });
  if (saved.state !== "answered") {
    // Its own words: they chose "I don't know, or I had no test".
    const isGene = key === "riskGene" && saved.state === "unknown";
    return [row(isGene ? t("en", "health.gene.unknown") : said(saved.state))];
  }
  switch (key) {
    case "sexAtBirth":
      return [row(t("en", `profile.sexAtBirth.${answered(answers.sexAtBirth) ?? "unknown"}`))];
    case "organs": {
      const organs = answered(answers.organs) ?? [];
      const names = organs.map((organ) => t("en", `health.organ.${organ}`));
      return [row(names.join(", ") || t("en", "health.organs.none"))];
    }
    case "heightCm":
    case "weightKg": {
      const measure = key === "heightCm" ? answers.heightCm : answers.weightKg;
      return [row(measure?.state === "answered" ? measureInWords(measure.typed) : "")];
    }
    case "smoking":
      return smokingInWords(row, answers, dates);
    case "hadCancer": {
      const { had, which } = { had: false, which: undefined, ...answered(answers.hadCancer) };
      if (!had) return [row(t("en", "health.cancer.no"))];
      const kinds = typeof which === "string" ? said(which) : which?.join(", ");
      return [row([t("en", "health.cancer.yes"), kinds].filter(Boolean).join(": "))];
    }
    case "riskGene": {
      const { has, which } = { has: false, which: undefined, ...answered(answers.riskGene) };
      if (!has) return [row(t("en", "health.gene.no"))];
      const gene = typeof which === "string" ? said(which) : which?.name;
      return [row([t("en", "health.gene.yes"), gene].filter(Boolean).join(": "))];
    }
    default:
      // eslint-disable-next-line security/detect-object-injection -- one of the four that are left
      return [row(t("en", STATEMENTS[key]))];
  }
}

/**
 * What was answered in one part, on one line, for while it is closed. Null if nothing was. That
 * they don't know or would rather not say is only there if it is all that they said.
 */
export function partInWords(
  keys: readonly AnswerKey[],
  answers: HealthAnswers,
  dates: Dates,
): string | null {
  const saved = keys.flatMap((key) => {
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    const answer = answers[key];
    const words = answerInWords(key, answers, dates)[0]?.value;
    return answer && words ? [{ key, words, isKnown: answer.state === "answered" }] : [];
  });
  const known = saved.filter(({ isKnown }) => isKnown);
  // The organs are the longest, so they come last.
  const inOrder = [
    ...known.filter(({ key }) => key !== "organs"),
    ...known.filter(({ key }) => key === "organs"),
  ];
  return inOrder.map(({ words }) => words).join(", ") || (saved[0]?.words ?? null);
}

function smokingInWords(
  row: (value: string) => AnswerRow,
  { smoking }: HealthAnswers,
  dates: Dates,
): AnswerRow[] {
  const value = answered(smoking);
  if (!value) return [];
  const first = row(t("en", `health.smoking.${value.status}`));
  if (value.status === "never") return [first];
  const { perDay, years, stopped } = value;
  const count = (many: number | NoValue | undefined, key: CopyKey) =>
    many === undefined
      ? null
      : typeof many === "string"
        ? said(many)
        : t("en", key, { count: many });
  return [
    first,
    {
      label: "health.smoking.perDay",
      value: count(perDay, "health.smoking.perDayValue"),
    },
    { label: "health.smoking.years", value: count(years, "health.smoking.yearsValue") },
    ...(value.status === "former"
      ? [
          {
            label: "health.smoking.stopped" as const,
            value: !stopped
              ? null
              : typeof stopped === "string"
                ? said(stopped)
                : dates.date(stopped.value),
          },
        ]
      : []),
  ];
}

/** From their height and weight, with what it is. It is never called good or bad. */
export function bmiInWords({ heightCm, weightKg }: HealthAnswers, locale: string): string | null {
  if (heightCm?.state !== "answered" || weightKg?.state !== "answered") return null;
  return bmiOf(heightCm.typed, weightKg.typed).toLocaleString(locale);
}
