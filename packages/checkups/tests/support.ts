import { schedule, type Person, type Rule, RULES, type Saved } from "../src/index.js";

import type { Checkup, CheckupRuleId, HealthAnswers } from "@familia/domain";

export const TODAY = "2026-06-15";
const at = "2026-01-01T00:00:00.000Z";

type Answers = { [K in keyof HealthAnswers]?: unknown };
/** Answers with the date that all of them have. */
export const answered = (values: Record<string, unknown>): Answers =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, { state: "answered", value, at }]),
  );
export const measured = (cm: number, kg: number): Answers => ({
  heightCm: { state: "answered", typed: { value: cm, unit: "cm" }, at },
  weightKg: { state: "answered", typed: { value: kg, unit: "kg" }, at },
});

/** Born so that today is the birthday on which they turn `age`. */
export const aged = (age: number, answers: Answers = {}, more: Partial<Person> = {}): Person => ({
  dateOfBirth: `${2026 - age}-06-15`,
  answers: answers as HealthAnswers,
  relatives: [],
  isSexuallyActive: null,
  hasHigherChance: null,
  ...more,
});

export const saved = (rule: CheckupRuleId, some: Partial<Saved> = {}): Saved => ({
  id: rule,
  rule,
  name: null,
  done: [],
  intervalMonths: null,
  nextOn: null,
  nextSetOn: null,
  isHidden: false,
  ...some,
});

const PRECISION = { 4: "year", 7: "month", 10: "day" } as const;
export const doneOn = (value: string, test: Checkup["done"][0]["test"] = null) => ({
  id: value,
  on: { value, precision: PRECISION[value.length as 4 | 7 | 10] },
  test,
});

export const all = (
  person: Person,
  records: Saved[] = [],
  { today = TODAY, rules = RULES }: { today?: string; rules?: readonly Rule[] | null } = {},
) => schedule({ today, person, saved: records, rules, showsSexualHealth: true });

/** One checkup, with the dates on which it was done. */
export function one(
  rule: CheckupRuleId,
  person: Person,
  done: ReturnType<typeof doneOn>[] = [],
  today = TODAY,
): Checkup {
  const found = all(person, [saved(rule, { done })], { today }).find(({ id }) => id === rule);
  if (!found) throw new Error(`no ${rule}`);
  return found;
}
