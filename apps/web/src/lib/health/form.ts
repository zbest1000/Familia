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
  NO_DATE,
  partsOfDate,
  problemOfParts,
  toPartialDate,
  writtenParts,
} from "@/lib/records/dates";

import type { HealthProfileChanges } from "@familia/sdk";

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
  /** "yes" is that there are some, which they still have to add. It is never sent. */
} & Record<NoneStatement, None | "answered" | "yes">;

/** What someone changed and has not saved. */
export type Draft = Partial<HealthForm> & {
  /** Whether `familyHistoryNone` was said beside a relative, so about the others. */
  aboutOthers?: boolean;
  /** The sex at birth that stood there when they said something about `organs`. */
  organsFor?: HealthForm["sexAtBirth"];
  /** The IDs of the records that were there when they said "yes", to add some. */
  known?: string[];
  /** What was saved of each answer when they changed it, or null: see `caughtUp`. */
  base?: Base;
  /** Answers that were changed elsewhere too, for them to choose. Nothing is saved before. */
  clashes?: AnswerKey[];
  /** They were sent to this screen because of it. */
  wrong?: FieldProblem;
};
type Base = Partial<Record<AnswerKey, unknown>>;

/** Only the answers in it, without what we keep beside them. */
function answersIn(draft: Draft): Partial<HealthForm> {
  /* eslint-disable @typescript-eslint/no-unused-vars -- what is left out */
  const { aboutOthers, organsFor, known, base, clashes, wrong, ...answers } = draft;
  /* eslint-enable @typescript-eslint/no-unused-vars */
  return answers;
}
const keysIn = (draft: Draft) => Object.keys(answersIn(draft)) as AnswerKey[];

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
export function numberIn(text: string): number | null {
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

/** The organs that fit a sex at birth, or null if nothing can be guessed. */
const usualOrgans = (sexAtBirth: HealthForm["sexAtBirth"]): Organ[] | null =>
  // eslint-disable-next-line security/detect-object-injection -- one of our own answers
  USUAL[sexAtBirth] ?? null;

/**
 * The organs that are ticked only because of the sex at birth that they are choosing right now.
 * Null once they have said anything about organs, also if they took it back, and if the sex at
 * birth was saved before: then they have seen the suggestion, and it isn't what they said.
 */
export function suggestedOrgans(draft: Draft, answers: HealthAnswers): Organ[] | null {
  if (!draft.sexAtBirth || draft.organs || answers.organs) return null;
  return usualOrgans(draft.sexAtBirth);
}

/**
 * Whether the organs were said for another sex at birth than the one that is shown now, which can
 * be the saved one again. They stay, because surgery and much else can be the reason, but the
 * person should look at them.
 */
export function isForAnotherSex(draft: Draft, answers: HealthAnswers): boolean {
  const now = draft.sexAtBirth ?? sexOf(answers);
  if (!(draft.organs?.state ?? answers.organs?.state)) return false;
  const before = draft.organs ? (draft.organsFor ?? "") : sexOf(answers);
  if (before === "" || before === now) return false;
  // Who takes back only the sex at birth says nothing about what was saved before.
  if (now === "") return draft.organs !== undefined;
  return !isSame(draft.organs ?? organsOf(answers), fittingOrgans(draft, answers));
}

/** What a button can put in for the sex at birth that is shown: what they said for it, if any. */
export function fittingOrgans(draft: Draft, answers: HealthAnswers): OrgansForm | null {
  const now = draft.sexAtBirth ?? sexOf(answers);
  if (answers.organs && now !== "" && now === sexOf(answers)) return organsOf(answers);
  const value = usualOrgans(now);
  return value && { state: "answered", value };
}

const organsOf = ({ organs }: HealthAnswers): OrgansForm => ({
  state: organs?.state ?? "",
  value: organs?.state === "answered" ? organs.value : [],
});

export const sexOf = ({ sexAtBirth }: HealthAnswers): HealthForm["sexAtBirth"] =>
  !sexAtBirth ? "" : sexAtBirth.state === "answered" ? sexAtBirth.value : sexAtBirth.state;

// ─── All of them ──────────────────────────────────────────────────────────

const noneOf = (saved: HealthAnswers[NoneStatement]): None | "answered" => saved?.state ?? "";

/** The questions as they were answered. */
export function formOf(answers: HealthAnswers, units: "metric" | "imperial"): HealthForm {
  const { smoking, hadCancer, riskGene } = answers;
  const smoked = smoking?.state === "answered" ? smoking.value : null;
  const stopped = smoked?.stopped;
  const cancer = hadCancer?.state === "answered" ? hadCancer.value : null;
  const gene = riskGene?.state === "answered" ? riskGene.value : null;
  const which = gene?.which;
  return {
    sexAtBirth: sexOf(answers),
    organs: organsOf(answers),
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

/**
 * Only what differs from what is saved. Organs that were taken away stay beside a sex at birth,
 * or they would be suggested again.
 */
export function onlyChanged(draft: Draft, saved: HealthForm): Draft {
  const { aboutOthers, organsFor, known, base = {}, clashes = [] } = draft;
  const answers = answersIn(draft);
  const isChanged = (key: string, value: unknown) => !isSame(value, Reflect.get(saved, key));
  const rest: Draft = Object.fromEntries(
    Object.entries(answers).filter(
      ([key, value]) =>
        isChanged(key, value) ||
        (key === "organs" && isChanged("sexAtBirth", answers.sexAtBirth ?? saved.sexAtBirth)),
    ),
  );
  const left = keysIn(rest);
  const clashing = clashes.filter((key) => left.includes(key));
  return {
    ...rest,
    ...(left.length > 0 && {
      base: Object.fromEntries(Object.entries(base).filter(([key]) => Object.hasOwn(rest, key))),
    }),
    ...(clashing.length > 0 && { clashes: clashing }),
    ...(rest.organs && organsFor !== undefined && { organsFor }),
    ...(known && Object.values(rest).includes("yes") && { known }),
    ...(rest.familyHistoryNone !== undefined && aboutOthers !== undefined && { aboutOthers }),
  };
}

/** With what is saved of each answer that they have changed only now. */
export function withBase(draft: Draft, answers: HealthAnswers): Draft {
  const now = keysIn(draft).map((key) => [key, Reflect.get(answers, key) ?? null]);
  return { ...draft, base: { ...(Object.fromEntries(now) as Base), ...draft.base } };
}

/** An answer without its date: saved again as it was, it is the same. */
const undated = (answer: unknown) => answer && { ...(answer as object), at: undefined };

/**
 * What they changed, after some of it was changed elsewhere too, in another tab or on another
 * device. What fits together is joined. What doesn't is in `clashes`, so that no answer from
 * elsewhere is replaced by someone who hasn't seen it.
 */
export function caughtUp(
  draft: Draft,
  answers: HealthAnswers,
  units: "metric" | "imperial",
): Draft {
  const base = new Map(Object.entries(draft.base ?? {}));
  const changed = keysIn(draft).filter(
    (key) => !isSame(undated(base.get(key)), undated(Reflect.get(answers, key) ?? null)),
  );
  if (changed.length === 0) return draft;
  const known = Object.entries(draft.base ?? {}).filter(([, answer]) => answer !== null);
  const [before, now] = [formOf(Object.fromEntries(known), units), formOf(answers, units)];
  const joined = changed.map((key) => {
    const [mine, old, saved] = [draft, before, now].map((form) => Reflect.get(form, key) as object);
    return { key, ...join(key, mine as object, old as object, saved as object) };
  });
  const clashes = joined.filter(({ clash }) => clash).map(({ key }) => key);
  const all = {
    ...draft,
    ...Object.fromEntries(joined.map(({ key, value }) => [key, value])),
    base: undefined,
    clashes: [...new Set([...(draft.clashes ?? []), ...clashes])],
  };
  return onlyChanged(withBase(all, answers), now);
}

/** In an answer of several fields, the one that says which of them there are. */
const HEADS: Partial<Record<AnswerKey, string>> = {
  smoking: "status",
  hadCancer: "had",
  riskGene: "has",
};
/** Fields that say one thing together. */
const TOGETHER = [
  ["which", "none"],
  ["stopped", "stoppedDeclined"],
];

/**
 * One answer that was changed here and elsewhere. Of one that has several fields, those that
 * they left alone are as they are saved now.
 */
function join<T extends object>(
  key: AnswerKey,
  mine: T,
  old: T,
  saved: T,
): { value: T; clash: boolean } {
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const head = HEADS[key];
  // "Yes, I'll add them" replaces nothing.
  if (!head) return { value: mine, clash: !isSame(mine, "yes") };
  // The fields belong to another answer now, so theirs stay together.
  if (Reflect.get(mine, head) !== Reflect.get(saved, head)) return { value: mine, clash: true };

  const isChanged = (to: T, field: string) =>
    !isSame(Reflect.get(to, field), Reflect.get(old, field));
  const changed = Object.keys(mine).filter((field) => isChanged(mine, field));
  const all = TOGETHER.filter((fields) => fields.some((one) => changed.includes(one))).flat();
  const kept = Object.entries(mine).filter(([field]) => [...changed, ...all].includes(field));
  const value = { ...saved, ...Object.fromEntries(kept) };
  const which =
    key === "hadCancer" &&
    joinedKinds(...([mine, old, saved] as unknown as [CancerForm, CancerForm, CancerForm]));
  if (which) return { value: { ...value, which }, clash: false };
  const isLost = (field: string) =>
    isChanged(saved, field) && !isSame(Reflect.get(value, field), Reflect.get(saved, field));
  return { value, clash: Object.keys(saved).some(isLost) };
}

/** Both lists, without what was taken out of either. Null if they can't be joined. */
function joinedKinds(mine: CancerForm, old: CancerForm, saved: CancerForm): string[] | null {
  if (mine.none || saved.none) return null;
  const [here, before, there] = [mine, old, saved].map(({ which }) =>
    which.map((name) => name.trim()).filter(Boolean),
  ) as [string[], string[], string[]];
  const isIn = (all: string[], name: string) =>
    all.some((one) => one.toLowerCase() === name.toLowerCase());
  const all = [
    ...there.filter((name) => isIn(here, name) || !isIn(before, name)),
    ...here.filter((name) => !isIn(there, name) && !isIn(before, name)),
  ];
  if (all.length > MOST.cancers) return null;
  return all.length > 0 ? all : [""];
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
  const all: Partial<HealthForm> = {
    ...answersIn(draft),
    ...(suggested && { organs: { state: "answered" as const, value: suggested } }),
  };
  const form = { ...saved, ...all };
  const given: [string, object][] = [];
  const clear: AnswerKey[] = [];
  for (const key of Object.keys(all)) {
    if (Reflect.get(form, key) === "yes") continue;
    const answer = toAnswer(key, form);
    if (answer) given.push([key, answer]);
    else if (Object.hasOwn(answers, key)) clear.push(key as AnswerKey);
  }
  // What this page knows of them. If one was changed elsewhere, they hear about it instead.
  const since = [...given.map(([key]) => key), ...clear].map((key) => [
    key,
    key === "sexAtBirth"
      ? sexOf(answers) || null
      : ((Reflect.get(answers, key) as { at: string } | undefined)?.at ?? null),
  ]);
  return {
    ...(given.length > 0 && { answers: Object.fromEntries(given) as HealthAnswersInput }),
    ...(clear.length > 0 && { clear }),
    ...(since.length > 0 && {
      since: Object.fromEntries(since) as NonNullable<HealthProfileChanges["since"]>,
    }),
  };
}

function problemOfNumber(id: string, { text }: Typed, max: number): FieldProblem | null {
  if (!text.trim()) return null;
  const number = /^\d{1,4}$/.test(text.trim()) ? Number(text) : 0;
  const message = t("en", "health.number.range", { min: 1, max });
  return number >= 1 && number <= max ? null : { id, message };
}

function problemOfSmoking(
  { status, perDay, years, stopped }: SmokingForm,
  born: string,
): FieldProblem | null {
  if (status !== "former" && status !== "current") return null;
  const found =
    problemOfNumber("perDay", perDay, MOST.perDay) ?? problemOfNumber("years", years, MOST.years);
  if (found) return found;
  if (status === "current") return null;
  const date = problemOfParts(stopped);
  if (date) return { id: `stopped-${date.part}`, message: t("en", date.message) };
  const known = writtenParts(stopped);
  // Only what can't be. What is unlikely is theirs to say.
  if (known && known < born.slice(0, known.length)) {
    return { id: "stopped-year", message: t("en", "health.smoking.stoppedImpossible") };
  }
  return null;
}

/** What the API refused in it: years that nobody can have smoked, or a date that is to come. */
export function refusedSmoking(
  why: "impossible" | "not_yet",
  { years }: SmokingForm,
): FieldProblem {
  if (why === "not_yet") return { id: "stopped-year", message: t("en", "date.future") };
  return years.text.trim()
    ? { id: "years", message: t("en", "health.smoking.yearsImpossible") }
    : { id: "stopped-year", message: t("en", "health.smoking.stoppedImpossible") };
}

const TO_ADD = {
  noAllergies: "health.allergies.addOne",
  noMedications: "health.medications.addOne",
  noConditions: "health.conditions.addOne",
} as const;

/** Of the first button beside an answer that was changed elsewhere too. */
export const clashId = (key: AnswerKey) => `clash-${key}`;

/**
 * The first thing in what they changed that they have to look at again, or that the API would
 * refuse. Not what depends on today: the clock of a device can be wrong, so the API says it, see
 * `refusedSmoking`. `born`: "1985-05-01". */
export function problemOf(draft: Draft, born: string): FieldProblem | null {
  const { heightCm, weightKg, smoking, hadCancer, riskGene, clashes = [] } = draft;
  if (clashes[0]) return { id: clashId(clashes[0]), message: t("en", "form.clash.choose") };
  const text = (id: string, label: CopyKey, value: string, limit: number) =>
    findProblem([{ id, label: t("en", label), value, limit }]);
  const toAdd = Object.entries(TO_ADD).find(([key]) => Reflect.get(draft, key) === "yes");
  if (toAdd) return { id: `${toAdd[0]}-yes`, message: t("en", toAdd[1]) };
  return (
    (heightCm && problemOfMeasure("heightCm", heightCm)) ||
    (weightKg && problemOfMeasure("weightKg", weightKg)) ||
    (smoking && problemOfSmoking(smoking, born)) ||
    (hadCancer?.had === "yes" &&
      hadCancer.which
        .map((name, i) => text(`cancer-${i}`, "health.cancer.which", name, TEXT_LIMITS.cancerName))
        .find(Boolean)) ||
    (riskGene?.has === "yes" &&
      text("gene", "health.gene.which", riskGene.which.text, TEXT_LIMITS.geneName)) ||
    null
  );
}
