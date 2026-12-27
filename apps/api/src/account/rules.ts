// Who may have an account, and what of it is copied. For signing up and for changing it.

import { LEGAL } from "@familia/copy";
import { ageOn } from "@familia/domain";
import { ConflictException } from "@nestjs/common";

const ADULT = 18;

/** The kinds that a person can agree to now. family_name_age waits until there are families. */
export type AgreeableKind = "terms" | "health_data";

/** Today in a time zone, as "YYYY-MM-DD", or in UTC if there is none that is known. */
function todayIn(timeZone: string | null | undefined): string {
  const zone = timeZone && isTimeZone(timeZone) ? timeZone : "UTC";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * Only the name of a zone, which is at most 14 hours ahead of UTC. JavaScript also takes an
 * offset such as "+23:59", with which someone would be 18 a day early.
 */
export function isTimeZone(name: string): boolean {
  if (!/^[a-z]/i.test(name)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** On the day that it is where the person is. */
export const isAdult = (dateOfBirth: string, timeZone: string | null | undefined): boolean =>
  ageOn(dateOfBirth, todayIn(timeZone)) >= ADULT;

/** People agree only to the text as it is now, which is the one that they were shown. */
export function requireNewest(accept: Partial<Record<AgreeableKind, string>>): void {
  for (const [kind, version] of Object.entries(accept)) {
    if (version !== LEGAL[kind as AgreeableKind].version) {
      throw new ConflictException({ error: "text_changed" });
    }
  }
}

/** The name on a person's own profile. */
export const displayName = (user: { firstName: string; lastName: string | null }): string =>
  [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
