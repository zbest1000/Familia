// Who may have an account, and what of it is copied. For signing up and for changing it.

import { type ConsentKind, LEGAL } from "@familia/copy";
import { ageGroup, teensCanSignUp } from "@familia/domain";
import { ConflictException } from "@nestjs/common";

export { isTimeZone, todayIn } from "@familia/domain";

/** On the day that it is where the person is. */
export const isAdult = (dateOfBirth: string, timeZone: string | null | undefined): boolean =>
  ageGroup(dateOfBirth, timeZone) === "adult";

/**
 * Why someone of this age can't have an account, or null. Someone from 13 to 17 can where the
 * rules in teen.ts of @familia/domain allow it, but can't use it before a guardian confirms.
 */
export function refusedForAge(
  person: { dateOfBirth: string; timezone: string | null | undefined; country: string },
  setting: { testersOnly: boolean },
): "adults_only" | "too_young" | null {
  const age = ageGroup(person.dateOfBirth, person.timezone);
  if (age === "adult") return null;
  if (!teensCanSignUp(person.country, setting)) return "adults_only";
  return age === "teen" ? null : "too_young";
}

/** People agree only to the text as it is now, which is the one that they were shown. */
export function requireNewest(accept: Partial<Record<ConsentKind, string>>): void {
  for (const [kind, version] of Object.entries(accept)) {
    if (version !== LEGAL[kind as ConsentKind].version) {
      throw new ConflictException({ error: "text_changed" });
    }
  }
}

/** The name on a person's own profile. */
export const displayName = (user: { firstName: string; lastName: string | null }): string =>
  [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
