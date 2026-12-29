// What the screen says about a checkup. It says what the source says and what the person told us,
// and never how someone's health is. The same sentences as on the website.

import { t, type CopyKey } from "@familia/copy";
import {
  todayHere,
  type Checkup,
  type CheckupInterval,
  type CheckupMissing,
  type CheckupReason,
  type Checkups,
} from "@familia/domain";

import type { Dates } from "./dates";

const text = (key: string, values?: Record<string, string | number>) =>
  t("en", key as CopyKey, values);

export const nameOf = ({ rule, name }: Checkup): string =>
  name ?? text(`checkups.rule.${rule}.name`);

/**
 * The address of a source, which goes on in the next line after a "/" or a "-", and not inside of a
 * word. Only to look at: give the address itself to a screen reader.
 */
export const addressToRead = (address: string): string =>
  address.replace(/[/-]/g, (sign) => `${sign}\u200b`);

/** Our words about it are a suggestion too, and never stand without their source. */
export const aboutOf = ({ rule, sources }: Checkup): string | null =>
  rule && sources.length > 0 ? text(`checkups.rule.${rule}.about`) : null;

const agesOf = ({ from = 0, to }: CheckupReason): string =>
  to === undefined
    ? t("en", "checkups.reason.agesFrom", { from })
    : from === 0
      ? t("en", "checkups.reason.agesTo", { to })
      : t("en", "checkups.reason.agesBetween", { from, to });

export const reasonInWords = (reason: CheckupReason): string =>
  text(`checkups.reason.${reason.fact}.${reason.outcome}`, {
    value: reason.value ?? "",
    ages: agesOf(reason),
  });

const MISSING = {
  not_answered: "checkups.missing.notAnswered",
  unknown: "checkups.missing.unknown",
  declined: "checkups.missing.declined",
} as const;

export const missingInWords = ({ fact, answer }: CheckupMissing): string =>
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  t("en", MISSING[answer], { what: text(`checkups.missing.${fact}`) });

/** They can still answer something. "I don't know" and "I'd rather not say" are answers too. */
export const isUnanswered = ({ missing }: Checkup): boolean =>
  missing.some(({ answer }) => answer === "not_answered");

/** All of our rules count in whole years. */
export function everyInWords(
  every: CheckupInterval | "once" | null,
  dependsOnTest: boolean,
): string | null {
  if (every === null) return null;
  if (every === "once") return t("en", "checkups.everyOnce");
  if (every.to === null) return t("en", "checkups.everyOpen");
  const [from, to] = [every.from / 12, every.to / 12];
  if (from !== to) {
    return t("en", dependsOnTest ? "checkups.everyByTest" : "checkups.everyRange", { from, to });
  }
  return from === 1
    ? t("en", "checkups.everyYear")
    : t("en", "checkups.everyYears", { count: from });
}

/** The last one, the next one and what else is to say about the time, one sentence each. */
export function timesInWords(checkup: Checkup, dates: Dates): string[] {
  const { done, status, next, nextFrom, every, ownIntervalMonths: months, reasons } = checkup;
  const [last] = done;
  const lines: (string | false)[] = [];
  if (last) {
    const date = dates.date(last.on.value);
    lines.push(
      last.test
        ? t("en", "checkups.lastTest", { date, test: text(`checkups.test.${last.test}`) })
        : t("en", "checkups.last", { date }),
    );
  } else if (status !== "not_applicable") lines.push(t("en", "checkups.noDate"));
  if (next) {
    const key = next >= todayHere() ? "checkups.next" : "checkups.dueSince";
    lines.push(t("en", key, { date: dates.date(next) }));
    lines.push(nextFrom === "own_date" && t("en", "checkups.ownDate"));
  } else if (status === "up_to_date") {
    lines.push(t("en", every === "once" ? "checkups.onceDone" : "checkups.askNext"));
  }
  if (nextFrom === "own_interval" && months) {
    const key = months === 1 ? "checkups.ownInterval.one" : "checkups.ownInterval.other";
    lines.push(t("en", key, { count: months }));
  }
  if (status === "discuss") {
    const isHistory = reasons.some(({ fact }) => fact === "cancer_history");
    lines.push(t("en", isHistory ? "checkups.otherSchedule" : "checkups.discuss"));
  }
  if (status === "needs_info") lines.push(t("en", "checkups.needsInfo"));
  return lines.filter((line) => line !== false);
}

/** The lists that are open, each by a name of its own. */
const lists = new Map<string, (checkups: Checkups) => void>();

/** For a list, which stays under the page where one is added. Call the answer to stop. */
export function hearAdded(list: string, hear: (checkups: Checkups) => void): () => void {
  lists.set(list, hear);
  return () => void lists.delete(list);
}

/** Gives the list that opened the page the checkups as they are now. Nothing of them is kept. */
export const tellAdded = (list: string, checkups: Checkups): void => lists.get(list)?.(checkups);
