// The health questions as the forms have them: what stands in them, what is wrong, what is sent.
//
// An empty text is always "not answered". It is never the same as "I don't know" or "I'd
// rather not say", which someone chose.

import { type CopyKey, t } from "@familia/copy";
import {
  inUnit,
  MEASURE_LIMITS,
  type AnswerKey,
  type HealthAnswers,
  type HealthAnswersInput,
  type MeasureUnit,
  type NoneStatement,
  type NoValue,
  type Organ,
  TEXT_LIMITS,
} from "@familia/domain";

import { type FieldProblem, findProblem } from "@/lib/field";
import {
  type DateParts,
  isBefore,
  NO_DATE,
  partsOfDate,
  problemOfParts,
  todayHere,
  toPartialDate,
  writtenParts,
} from "@/lib/records/dates";

/** Instead of a value: nothing yet, or one of the two answers without one. */
export type None = "" | NoValue;
/** A detail that is typed. If `none` is not empty, `text` is. */
export type Typed = { text: string; none: None };

export type OrgansForm = { state: "" | "answered" | NoValue; value: Organ[] };
/** `a` is the number, or the feet, and `b` the inches. */
export type MeasureForm = { unit: MeasureUnit; a: string; b: string; none: None };
export type SmokingForm = {
  status: None | "never" | "former" | "current";
  perDay: Typed;
  years: Typed;
  stopped: DateParts;
  stoppedDeclined: boolean;
};
export type CancerForm = { had: None | "yes" | "no"; which: string[]; none: None };
export type GeneForm = { has: None | "yes" | "no"; which: Typed };

/** All questions but the relatives, who are entries of their own. */
export type HealthForm = {
  sexAtBirth: None | "female" | "male" | "intersex";
  organs: OrgansForm;
  heightCm: MeasureForm;
  weightKg: MeasureForm;
  smoking: SmokingForm;
  hadCancer: CancerForm;
  riskGene: GeneForm;
} & Record<NoneStatement, None | "answered">;

/** What someone changed and has not saved. */
export type Draft = Partial<HealthForm>;

/** As of today, the most and least that the API takes. */
export const MOST = { perDay: 200, years: 100, cancers: 20 } as const;

export const NOTHING: Typed = { text: "", none: "" };

const typedOf = (detail: number | NoValue | undefined): Typed =>
  typeof detail === "number"
    ? { text: String(detail), none: "" }
    : { text: "", none: detail ?? "" };

// ─── Height and weight ────────────────────────────────────────────────────

/** To so many decimals. By its digits, because 171.45 is a little less inside a computer. */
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
function numberIn(text: string): number | null {
  const written = text.trim().replace(",", ".");
  const [whole = "", decimals = "0", ...more] = written.split(".");
  const isNumber = /^\d{1,5}$/.test(whole) && /^\d{1,2}$/.test(decimals) && more.length === 0;
  return isNumber ? Number(written) : null;
}

/** What was typed as a number in its unit, or null. */
function valueOf({ unit, a, b }: MeasureForm): number | null {
  if (unit !== "in") return numberIn(a);
  const feet = a.trim() ? numberIn(a) : 0;
  const inches = b.trim() ? numberIn(b) : 0;
  if (feet === null || inches === null || !Number.isInteger(feet)) return null;
  return rounded(feet * 12 + inches, 2);
}

const isEmpty = ({ a, b }: MeasureForm) => !a.trim() && !b.trim();

/**
 * What stands in the fields when they show another unit. What was typed stays as it was until
 * someone types in the new fields, so looking at both units changes nothing.
 */
export function shownIn(form: MeasureForm, unit: MeasureUnit): { a: string; b: string } {
  if (form.unit === unit || isEmpty(form)) return { a: form.a, b: form.b };
  const value = valueOf(form);
  if (value === null) return { a: form.a, b: form.b };
  // One decimal is as much as anyone wants to read.
  const other = rounded(inUnit({ value, unit: form.unit } as never, unit as never), 1);
  return fieldsOf(other, unit);
}

const measureOf = (
  saved: HealthAnswers["heightCm"] | HealthAnswers["weightKg"],
  usual: MeasureUnit,
): MeasureForm => {
  if (saved?.state !== "answered") return { unit: usual, a: "", b: "", none: saved?.state ?? "" };
  const { value, unit } = saved.typed;
  return { unit, ...fieldsOf(value, unit), none: "" };
};

/** "180 cm" or "5 ft 11 in", as it was typed. */
export function measureInWords(typed: { value: number; unit: MeasureUnit }): string {
  const { value, unit } = typed;
  if (unit === "in") return t("en", "health.height.inValue", feetOf(value));
  const key = unit === "cm" ? "height.cm" : unit === "kg" ? "weight.kg" : "weight.lb";
  return t("en", `health.${key}Value`, { value: plain(value) });
}

function problemOfMeasure(id: string, form: MeasureForm): FieldProblem | null {
  if (form.none || isEmpty(form)) return null;
  const { unit } = form;
  const value = valueOf(form);
  if (value === null) return { id, message: t("en", "health.measure.number") };
  // eslint-disable-next-line security/detect-object-injection -- one of four units
  const { min, max } = MEASURE_LIMITS[unit];
  if (value >= min && value <= max) return null;
  if (unit === "in") {
    const [from, to] = [min, max].map((inches) => t("en", "health.height.inValue", feetOf(inches)));
    return { id, message: t("en", "health.height.inRange", { min: from ?? "", max: to ?? "" }) };
  }
  const key = unit === "cm" ? "height.cm" : unit === "kg" ? "weight.kg" : "weight.lb";
  return { id, message: t("en", `health.${key}Range`, { min, max }) };
}

// ─── Organs ───────────────────────────────────────────────────────────────

export const ORGANS = ["cervix", "uterus", "ovaries", "breasts", "prostate"] as const;

/** What is ticked for them if they said nothing about it. Only on the screen. */
const USUAL: Partial<Record<HealthForm["sexAtBirth"], Organ[]>> = {
  female: ["cervix", "uterus", "ovaries", "breasts"],
  male: ["prostate"],
};

/**
 * The organs that are ticked only because of the sex at birth. Null as soon as the person has
 * said anything about them, also if they took it back.
 */
export function suggestedOrgans(draft: Draft, answers: HealthAnswers): Organ[] | null {
  if (draft.organs || answers.organs) return null;
  return USUAL[draft.sexAtBirth ?? sexOf(answers)] ?? null;
}

const sexOf = ({ sexAtBirth }: HealthAnswers): HealthForm["sexAtBirth"] =>
  !sexAtBirth ? "" : sexAtBirth.state === "answered" ? sexAtBirth.value : sexAtBirth.state;

// ─── All of them ──────────────────────────────────────────────────────────

const noneOf = (saved: HealthAnswers[NoneStatement]): None | "answered" => saved?.state ?? "";

/** The questions as they were answered. */
export function formOf(answers: HealthAnswers, units: "metric" | "imperial"): HealthForm {
  const { organs, smoking, hadCancer, riskGene } = answers;
  const smoked = smoking?.state === "answered" ? smoking.value : null;
  const stopped = smoked?.stopped;
  const cancer = hadCancer?.state === "answered" ? hadCancer.value : null;
  const gene = riskGene?.state === "answered" ? riskGene.value : null;
  const which = gene?.which;
  return {
    sexAtBirth: sexOf(answers),
    organs: {
      state: organs?.state ?? "",
      value: organs?.state === "answered" ? organs.value : [],
    },
    heightCm: measureOf(answers.heightCm, units === "metric" ? "cm" : "in"),
    weightKg: measureOf(answers.weightKg, units === "metric" ? "kg" : "lb"),
    noAllergies: noneOf(answers.noAllergies),
    noMedications: noneOf(answers.noMedications),
    noConditions: noneOf(answers.noConditions),
    familyHistoryNone: noneOf(answers.familyHistoryNone),
    smoking: {
      status: smoked?.status ?? (smoking?.state === "answered" ? "" : (smoking?.state ?? "")),
      perDay: typedOf(smoked?.perDay),
      years: typedOf(smoked?.years),
      stopped:
        typeof stopped === "object"
          ? partsOfDate(stopped)
          : { ...NO_DATE, unknown: stopped === "unknown" },
      stoppedDeclined: stopped === "declined",
    },
    hadCancer: {
      had: cancer ? (cancer.had ? "yes" : "no") : ((hadCancer?.state ?? "") as None),
      which: Array.isArray(cancer?.which) ? cancer.which : [""],
      none: typeof cancer?.which === "string" ? cancer.which : "",
    },
    riskGene: {
      has: gene ? (gene.has ? "yes" : "no") : ((riskGene?.state ?? "") as None),
      which:
        typeof which === "object"
          ? { text: which.name, none: "" }
          : { text: "", none: which ?? "" },
    },
  };
}

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Only what differs from what is saved. What they said about organs stays: see `suggestedOrgans`. */
export function onlyChanged(draft: Draft, saved: HealthForm): Draft {
  const entries = Object.entries(draft).filter(
    ([key, value]) =>
      !isSame(value, Reflect.get(saved, key)) || (key === "organs" && saved.organs.state === ""),
  );
  return Object.fromEntries(entries);
}

/** A detail as the API takes it: left out if nothing was said. */
const detail = <T>({ text, none }: Typed, read: (text: string) => T): T | NoValue | undefined =>
  none || (text.trim() ? read(text.trim()) : undefined);

function toSmoking({ status, perDay, years, stopped, stoppedDeclined }: SmokingForm) {
  if (status === "" || status === "unknown" || status === "declined") return null;
  if (status === "never") return { status };
  const date = stoppedDeclined ? "declined" : stopped.unknown ? "unknown" : toPartialDate(stopped);
  const parts = {
    perDay: detail(perDay, Number),
    years: detail(years, Number),
    stopped: status === "former" ? (date ?? undefined) : undefined,
  };
  return { status, ...withoutGaps(parts) };
}

const withoutGaps = <T extends object>(parts: T) =>
  Object.fromEntries(Object.entries(parts).filter(([, value]) => value !== undefined));

/** One question as the API takes it, or null for "not answered". */
function toAnswer(key: string, form: HealthForm): object | null {
  const noValue = (state: string) =>
    state === "unknown" || state === "declined" ? { state } : null;
  const answered = (value: unknown) => ({ state: "answered", value });
  switch (key) {
    case "sexAtBirth":
      return noValue(form.sexAtBirth) ?? (form.sexAtBirth ? answered(form.sexAtBirth) : null);
    case "organs": {
      const { state, value } = form.organs;
      return noValue(state) ?? (state ? answered(value) : null);
    }
    case "heightCm":
    case "weightKg": {
      const measure = key === "heightCm" ? form.heightCm : form.weightKg;
      if (measure.none) return { state: measure.none };
      if (isEmpty(measure)) return null;
      return { state: "answered", typed: { value: valueOf(measure), unit: measure.unit } };
    }
    case "smoking": {
      const value = toSmoking(form.smoking);
      return value ? answered(value) : noValue(form.smoking.status);
    }
    case "hadCancer": {
      const { had, which, none } = form.hadCancer;
      if (had !== "yes" && had !== "no") return noValue(had);
      const names = which.map((name) => name.trim()).filter(Boolean);
      const kinds = none || (names.length > 0 ? names : undefined);
      return answered({ had: had === "yes", ...(had === "yes" && withoutGaps({ which: kinds })) });
    }
    case "riskGene": {
      const { has, which } = form.riskGene;
      if (has !== "yes" && has !== "no") return noValue(has);
      const gene = detail(which, (name) => ({ name }));
      return answered({ has: has === "yes", ...(has === "yes" && withoutGaps({ which: gene })) });
    }
    default: {
      const state = form[key as NoneStatement];
      return noValue(state) ?? (state ? answered(true) : null);
    }
  }
}

/** Only what the person changed, or saw as a suggestion and let stand. */
export function toSend(draft: Draft, saved: HealthForm, answers: HealthAnswers) {
  const suggested = suggestedOrgans(draft, answers);
  const all: Draft = {
    ...draft,
    ...(suggested && { organs: { state: "answered" as const, value: suggested } }),
  };
  const form = { ...saved, ...all };
  const given: [string, object][] = [];
  const clear: AnswerKey[] = [];
  for (const key of Object.keys(all)) {
    const answer = toAnswer(key, form);
    if (answer) given.push([key, answer]);
    else if (Object.hasOwn(answers, key)) clear.push(key as AnswerKey);
  }
  return {
    ...(given.length > 0 && { answers: Object.fromEntries(given) as HealthAnswersInput }),
    ...(clear.length > 0 && { clear }),
  };
}

function problemOfNumber(id: string, { text }: Typed, max: number): FieldProblem | null {
  if (!text.trim()) return null;
  const number = /^\d{1,4}$/.test(text.trim()) ? Number(text) : 0;
  const message = t("en", "health.number.range", { min: 1, max });
  return number >= 1 && number <= max ? null : { id, message };
}

function problemOfSmoking({ status, perDay, years, stopped }: SmokingForm): FieldProblem | null {
  if (status !== "former" && status !== "current") return null;
  const found =
    problemOfNumber("perDay", perDay, MOST.perDay) ?? problemOfNumber("years", years, MOST.years);
  if (found || status === "current") return found;
  const date = problemOfParts(stopped);
  if (date) return { id: `stopped-${date.part}`, message: t("en", date.message) };
  const known = writtenParts(stopped);
  if (known && isBefore(todayHere(), known)) {
    return { id: "stopped-year", message: t("en", "date.future") };
  }
  return null;
}

/** The first thing in what they changed that the API would refuse. */
export function problemOf(draft: Draft): FieldProblem | null {
  const { heightCm, weightKg, smoking, hadCancer, riskGene } = draft;
  const text = (id: string, label: CopyKey, value: string, limit: number) =>
    findProblem([{ id, label: t("en", label), value, limit }]);
  return (
    (heightCm && problemOfMeasure("heightCm", heightCm)) ||
    (weightKg && problemOfMeasure("weightKg", weightKg)) ||
    (smoking && problemOfSmoking(smoking)) ||
    (hadCancer?.had === "yes" &&
      hadCancer.which
        .map((name, i) => text(`cancer-${i}`, "health.cancer.which", name, TEXT_LIMITS.cancerName))
        .find(Boolean)) ||
    (riskGene?.has === "yes" &&
      text("gene", "health.gene.which", riskGene.which.text, TEXT_LIMITS.geneName)) ||
    null
  );
}
