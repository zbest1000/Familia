// Which checkups someone has, and when the next one is. The same input always gives the same
// answer: it reads no clock and no database.

import { ageOn, looksSensitive } from "@familia/domain";

import { addMonths, daysBetween, firstDayOf, lastDayOf } from "./dates.js";
import { type Fit, fitOf, isWithin, type Person } from "./person.js";
import { type Band, type Rule, RULES } from "./rules.js";

import type { Checkup, CheckupInterval, CheckupTest } from "@familia/domain";

/** Due this many days before its date. */
export const DUE_DAYS = 60;
/** "Coming up" this many days before it. Further away, there is nothing to think of yet. */
export const UPCOMING_DAYS = 180;

/** What the person saved about one checkup. */
export type Saved = {
  id: string;
  rule: string | null;
  name: string | null;
  done: Checkup["done"];
  intervalMonths: number | null;
  /**
   * The next date that they planned or were given, and the day on which they said so. If they
   * said it with a date on which it was done, the last day which that can be, if it is later.
   */
  nextOn: string | null;
  nextSetOn: string | null;
  isHidden: boolean;
};

export type ScheduleInput = {
  today: string;
  person: Person;
  saved: readonly Saved[];
  /** Null: no suggestions, only what the person saved. */
  rules: readonly Rule[] | null;
  showsSexualHealth: boolean;
};

type When = Pick<Checkup, "status" | "next" | "nextFrom">;

const NOTHING: Omit<Saved, "id" | "rule" | "name"> = {
  done: [],
  intervalMonths: null,
  nextOn: null,
  nextSetOn: null,
  isHidden: false,
};

const newestFirst = (done: Checkup["done"]) =>
  [...done].sort(
    (a, b) =>
      lastDayOf(b.on.value).localeCompare(lastDayOf(a.on.value)) ||
      b.on.value.localeCompare(a.on.value),
  );

/** `late` is the last day on which it isn't late, or null if it never is. */
function statusOn(today: string, next: string, late: string | null): When["status"] {
  if (late !== null && today > late) return "overdue";
  const days = daysBetween(today, next);
  if (days <= DUE_DAYS) return "due";
  return days <= UPCOMING_DAYS ? "upcoming" : "up_to_date";
}

/**
 * When the next one is, after those that were done. Of a date that is only partly known, the
 * first day counts for "due" and the last one for "overdue", so nobody is called late who may
 * not be. Where a test lasts longer than a later one, it still counts.
 */
function nextAfter(
  done: Checkup["done"],
  intervalFor: (test: CheckupTest | null) => CheckupInterval,
): { next: string; late: string | null } | null {
  const all = done.map(({ on, test }) => {
    const { from, to } = intervalFor(test);
    return {
      next: addMonths(firstDayOf(on.value), from),
      late: to === null ? null : addMonths(lastDayOf(on.value), to),
    };
  });
  const [first, ...others] = all;
  if (!first) return null;
  return others.reduce(
    (best, one) => ({
      next: one.next > best.next ? one.next : best.next,
      late:
        best.late === null || one.late === null
          ? null
          : one.late > best.late
            ? one.late
            : best.late,
    }),
    first,
  );
}

/** By what the person's doctor told them. Null if they told them nothing, or it is over. */
function ownWhen({ done, intervalMonths, nextOn, nextSetOn }: Saved, today: string): When | null {
  // One that was done on that day, or since they set it, was the one that it was for.
  const isFor = (day: string) =>
    (nextOn !== null && day >= nextOn) || (nextSetOn !== null && day > nextSetOn);
  // Of a date that is only partly known, the first day counts until then: it may be the visit
  // at which they were given the date. Afterwards the last one, so nobody is called late who may
  // not be. But one that ends on the day they set it on is the one they set it with.
  const hasPassed = nextOn !== null && nextOn < today;
  const isOver = done.some(({ on: { value } }) => {
    const last = lastDayOf(value);
    return isFor(firstDayOf(value)) || (hasPassed && last !== nextSetOn && isFor(last));
  });
  if (nextOn && !isOver) {
    return { status: statusOn(today, nextOn, nextOn), next: nextOn, nextFrom: "own_date" };
  }
  if (!intervalMonths) return null;
  const after = nextAfter(done, () => ({ from: intervalMonths, to: intervalMonths }));
  if (!after) return { status: "due", next: null, nextFrom: "own_interval" };
  const { next, late } = after;
  return { status: statusOn(today, next, late), next, nextFrom: "own_interval" };
}

const bandOf = (rule: Rule, age: number): Band | undefined =>
  Array.isArray(rule.every)
    ? (rule.every as readonly Band[]).find(({ ages }) => isWithin(age, ages))
    : undefined;

/** By the rule, for someone whom it is for. */
function ruleWhen(rule: Rule, { done }: Saved, person: Person, today: string): When {
  const none: When = { status: "due", next: null, nextFrom: null };
  if (rule.every === "discuss") return { ...none, status: "discuss" };
  if (done.length === 0) return none;
  const band = bandOf(rule, ageOn(person.dateOfBirth, today));
  const timeAfter = (test: CheckupTest | null) =>
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    (test && band?.byTest?.[test]) || band?.every;
  const after = band && nextAfter(done, (test) => timeAfter(test) ?? band.every);
  // One is enough, or the source gives no time for the next.
  if (!after) return { ...none, status: "up_to_date" };
  const { next, late } = after;
  // By then, the rule is not for them any more.
  if (ageOn(person.dateOfBirth, next) > (rule.ages.to ?? Infinity)) {
    return { ...none, status: "up_to_date" };
  }
  return { status: statusOn(today, next, late), next, nextFrom: "rule" };
}

const STATUS_WITHOUT_RULE = {
  no: "not_applicable",
  ask: "discuss",
  needs_info: "needs_info",
} as const;

function ofRule(rule: Rule, saved: Saved, person: Person, today: string): Checkup {
  const fit: Fit = fitOf(rule, person, today);
  const byRule: When =
    fit.outcome === "yes"
      ? ruleWhen(rule, saved, person, today)
      : { status: STATUS_WITHOUT_RULE[fit.outcome], next: null, nextFrom: null };
  const band = bandOf(rule, ageOn(person.dateOfBirth, today));
  const tests = Array.isArray(rule.every)
    ? (rule.every as readonly Band[]).flatMap(({ byTest }) => Object.keys(byTest ?? {}))
    : [];
  return {
    ...common(saved, rule.section),
    rule: rule.id,
    // What a doctor told them goes before any rule.
    ...(ownWhen(saved, today) ?? byRule),
    every: fit.outcome !== "yes" ? null : rule.every === "once" ? "once" : (band?.every ?? null),
    reasons: fit.reasons,
    missing: fit.missing,
    tests: tests as CheckupTest[],
    sources: [...rule.sources],
    isReviewed: rule.review !== null,
  };
}

const common = (saved: Saved, section: Checkup["section"]) => {
  const { id, name, done, intervalMonths, nextOn, isHidden } = saved;
  const isSensitive = section === "sexual" || looksSensitive(name);
  return {
    ...{ id, name, section, isSensitive, done, isHidden },
    ...{ ownIntervalMonths: intervalMonths, ownNextOn: nextOn },
  };
};

/** Without a rule: only what the person said about it. */
function ofPerson(saved: Saved, today: string): Checkup {
  const known = RULES.find(({ id }) => id === saved.rule);
  const none = { status: "no_schedule", next: null, nextFrom: null } as const;
  return {
    ...common(saved, known?.section ?? "own"),
    rule: known?.id ?? null,
    ...(ownWhen(saved, today) ?? none),
    ...{ every: null, reasons: [], missing: [], tests: [], sources: [], isReviewed: false },
  };
}

/** Every checkup of the person: those with a rule in the order of the rules, then their own. */
export function schedule(input: ScheduleInput): Checkup[] {
  const { today, person, rules, showsSexualHealth } = input;
  const saved = input.saved.map((one) => ({ ...one, done: newestFirst(one.done) }));
  const isShown = (section: Checkup["section"]) => section !== "sexual" || showsSexualHealth;
  const suggested = (rules ?? [])
    .filter(({ section }) => isShown(section))
    .map((rule) => {
      const known = saved.find((one) => one.rule === rule.id);
      return ofRule(
        rule,
        known ?? { ...NOTHING, id: rule.id, rule: rule.id, name: null },
        person,
        today,
      );
    });
  const others = saved
    .filter((one) => !suggested.some(({ rule }) => rule !== null && rule === one.rule))
    .map((one) => ofPerson(one, today))
    .filter(({ section, status, done }) => {
      if (section === "own") return true;
      // One of ours without a suggestion is there only for what the person said about it.
      return isShown(section) && (done.length > 0 || status !== "no_schedule");
    });
  return [...suggested, ...others];
}

/** The rules that may be shown: those that a doctor has reviewed, and all in a test version. */
export function rulesFor({
  country,
  isTestVersion,
  rules = RULES,
}: {
  country: string | null;
  isTestVersion: boolean;
  rules?: readonly Rule[];
}): { suggestions: "shown" | "not_reviewed" | "other_country"; rules: readonly Rule[] | null } {
  const shown = isTestVersion ? rules : rules.filter(({ review }) => review !== null);
  if (shown.length === 0) return { suggestions: "not_reviewed", rules: null };
  // All of them come from organizations in the US.
  if (country !== "US") return { suggestions: "other_country", rules: null };
  return { suggestions: "shown", rules: shown };
}
