// Whether a rule is for a person, by what they told us. Nothing is taken from free text.

import { ageOn, bmiOf } from "@familia/domain";

import { addMonths, lastDayOf } from "./dates.js";
import {
  DIABETES_BMI,
  LUNG_PACK_YEARS,
  LUNG_YEARS_SINCE_STOPPED,
  type Need,
  type Rule,
} from "./rules.js";

import type {
  CheckupMissing,
  CheckupReason,
  FamilyCondition,
  HealthAnswers,
  Organ,
} from "@familia/domain";

export type Person = {
  /** YYYY-MM-DD */
  dateOfBirth: string;
  answers: HealthAnswers;
  /** The cancers of parents, siblings and children. */
  relatives: readonly FamilyCondition[];
  isSexuallyActive: boolean | null;
  hasHigherChance: boolean | null;
};

type Found = Omit<CheckupReason, "fact"> | { missing: CheckupMissing["answer"] };

const yesOrNo = (is: boolean): Found => ({ outcome: is ? "yes" : "no" });

/** What can be read from an answer, or why nothing can. */
function read<A extends { state: string }>(
  answer: A | undefined,
  use: (answer: Extract<A, { state: "answered" }>) => Found,
): Found {
  if (!answer) return { missing: "not_answered" };
  if (answer.state === "answered") return use(answer as Extract<A, { state: "answered" }>);
  return { missing: answer.state === "declined" ? "declined" : "unknown" };
}

const wasBorn = ({ answers }: Person, sex: "female" | "male") =>
  read(answers.sexAtBirth, ({ value }) =>
    // The sources speak of women and men only.
    value === "intersex" ? { outcome: "ask" } : yesOrNo(value === sex),
  );

const has = ({ answers }: Person, organ: Organ) =>
  read(answers.organs, ({ value }) => yesOrNo(value.includes(organ)));

function smokedEnough({ answers }: Person): Found {
  return read(answers.smoking, ({ value: { status, perDay, years } }) => {
    if (status === "never") return { outcome: "no" };
    for (const part of [perDay, years]) {
      if (part === undefined) return { missing: "not_answered" };
      if (typeof part === "string") return { missing: part };
    }
    const packYears = (Number(perDay) * Number(years)) / 20;
    return yesOrNo(packYears >= LUNG_PACK_YEARS);
  });
}

function smokesOrStopped({ answers }: Person, today: string): Found {
  return read(answers.smoking, ({ value: { status, stopped } }) => {
    if (status !== "former") return yesOrNo(status === "current");
    if (stopped === undefined) return { missing: "not_answered" };
    if (typeof stopped === "string") return { missing: stopped };
    // Of a year only, the last day: rather one year too long than too short.
    const until = addMonths(lastDayOf(stopped.value), LUNG_YEARS_SINCE_STOPPED * 12);
    return yesOrNo(today <= until);
  });
}

const bmi = ({ answers }: Person) =>
  read(answers.heightCm, ({ typed: height }) =>
    read(answers.weightKg, ({ typed: weight }) => {
      // Not rounded, but for the last digits, where a computer may write 25 as 24.999999999999996.
      const exact = bmiOf(height, weight, 6);
      const isEnough = exact >= DIABETES_BMI;
      const shown = bmiOf(height, weight);
      // 24.98 is not 25, so it isn't shown as 25 either.
      const value = !isEnough && shown >= DIABETES_BMI ? Math.floor(exact * 100) / 100 : shown;
      return { ...yesOrNo(isEnough), value } as Found;
    }),
  );

const chosen = (answer: boolean | null): Found =>
  answer === null ? { missing: "not_answered" } : yesOrNo(answer);

const FIND: Record<Need, (person: Person, today: string) => Found> = {
  female_at_birth: (person) => wasBorn(person, "female"),
  male_at_birth: (person) => wasBorn(person, "male"),
  cervix: (person) => has(person, "cervix"),
  breasts: (person) => has(person, "breasts"),
  prostate: (person) => has(person, "prostate"),
  ever_smoked: ({ answers }) =>
    read(answers.smoking, ({ value }) => yesOrNo(value.status !== "never")),
  pack_years: smokedEnough,
  smokes_or_stopped: smokesOrStopped,
  bmi,
  sexually_active: ({ isSexuallyActive }) => chosen(isSexuallyActive),
  higher_chance: ({ hasHigherChance }) => chosen(hasHigherChance),
};

/** Whether they said something that makes their risk another than the average. */
function mayHaveOtherRisk(rule: Rule, { answers, relatives }: Person): boolean {
  if (!rule.averageRiskOnly) return false;
  const { hadCancer, riskGene } = answers;
  return (
    (hadCancer?.state === "answered" && hadCancer.value.had) ||
    (riskGene?.state === "answered" && riskGene.value.has) ||
    rule.averageRiskOnly.relatives.some((cancer) => relatives.includes(cancer))
  );
}

export const isWithin = (age: number, { from, to = Infinity }: Rule["ages"]): boolean =>
  age >= from && age <= to;

export type Fit = {
  outcome: "yes" | "no" | "ask" | "needs_info";
  reasons: CheckupReason[];
  missing: CheckupMissing[];
};

/** Whether the rule is for them. One thing that rules it out is enough, whatever is missing. */
export function fitOf(rule: Rule, person: Person, today: string): Fit {
  const reasons: CheckupReason[] = [];
  const missing: CheckupMissing[] = [];
  for (const fact of rule.needs) {
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    const found = FIND[fact](person, today);
    if ("missing" in found) missing.push({ fact, answer: found.missing });
    else reasons.push({ fact, ...found });
  }
  const age = ageOn(person.dateOfBirth, today);
  const ofAge: CheckupReason = {
    fact: "age",
    outcome: isWithin(age, rule.ages) ? "yes" : "no",
    value: age,
    ...rule.ages,
  };
  const against = reasons.filter(({ outcome }) => outcome === "no");
  if (against.length > 0) return { outcome: "no", reasons: against, missing: [] };

  // Such people may need it earlier, later or more often. So their age doesn't rule it out. But
  // what is missing may, so that comes first.
  if (mayHaveOtherRisk(rule, person)) {
    return {
      outcome: missing.length > 0 ? "needs_info" : "ask",
      reasons: [{ fact: "cancer_history", outcome: "ask" }],
      missing,
    };
  }
  if (ofAge.outcome === "no") return { outcome: "no", reasons: [ofAge], missing: [] };
  // A rule for all ages has none to give as a reason.
  const hasAges = rule.ages.from > 0 || rule.ages.to !== undefined;
  const all = hasAges ? [ofAge, ...reasons] : reasons;
  if (missing.length > 0) return { outcome: "needs_info", reasons: all, missing };
  const isAsk = all.some(({ outcome }) => outcome === "ask");
  return { outcome: isAsk ? "ask" : "yes", reasons: all, missing: [] };
}
