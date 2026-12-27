import {
  CountryCode,
  EmailAddress,
  isBirthDate,
  SexAtBirth,
  TEXT_LIMITS,
  User,
} from "@familia/domain";
import { z } from "zod";

import { nameText, visibleText } from "../common/visible-text";

import { isTimeZone } from "./rules";

/** The date where it is latest: for some people it is tomorrow already. */
const latestToday = () => new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10);

const Name = nameText(TEXT_LIMITS.personName);
const BirthDate = z
  .string()
  .refine((date) => isBirthDate(date, latestToday()), "not a possible date of birth");
const TimeZone = z.string().refine(isTimeZone, "not a known time zone");
const Version = z.string().max(40);

/** What nobody can have an account without. */
const Needed = {
  dateOfBirth: BirthDate,
  country: CountryCode,
  // From the browser and not from the person, so one that is not known here is left out.
  timezone: TimeZone.optional().catch(undefined),
  // Strict, so that nobody believes they agreed to anything else.
  accept: z.strictObject({ terms: Version, health_data: Version }),
};

export const CompleteSignupDto = z.object({
  /** The one that the page shows. Another tab may have confirmed another one meanwhile. */
  email: EmailAddress,
  firstName: Name,
  lastName: Name.optional(),
  ...Needed,
});
export type CompleteSignupDto = z.infer<typeof CompleteSignupDto>;

/** For an account that exists, whose name is known. Null takes the last name out. */
export const SetUpAccountDto = z.object({
  firstName: Name.optional(),
  lastName: Name.nullable().optional(),
  ...Needed,
});
export type SetUpAccountDto = z.infer<typeof SetUpAccountDto>;

/** Null takes an answer back. */
export const ChangeAccountDto = z
  .object({
    firstName: Name.optional(),
    lastName: Name.nullable().optional(),
    dateOfBirth: BirthDate.optional(),
    country: CountryCode.optional(),
    preferredUnits: User.shape.preferredUnits.unwrap().optional(),
    sexAtBirth: SexAtBirth.nullable().optional(),
    genderIdentity: visibleText(TEXT_LIMITS.genderIdentity).nullable().optional(),
    /** They would rather not say. */
    genderDeclined: z.boolean().optional(),
    timezone: TimeZone.optional(),
  })
  .refine(
    ({ genderIdentity, genderDeclined }) => !(genderIdentity && genderDeclined),
    "a gender and rather not say exclude each other",
  );
export type ChangeAccountDto = z.infer<typeof ChangeAccountDto>;

/** Not family_name_age: people agree to that when they create or join a family. */
export const AcceptTextDto = z.object({ kind: z.enum(["terms", "health_data"]), version: Version });
export type AcceptTextDto = z.infer<typeof AcceptTextDto>;
