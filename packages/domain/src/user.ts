import { Iso8601, isPartialDateValue, Uuid } from "./common.js";
import { CountryCode } from "./country.js";
import { EmailAddress } from "./sign-in.js";
import { z } from "./zod.js";

export const SexAtBirth = z.enum(["female", "male", "intersex", "unknown", "prefer_not_to_say"]);

/** The year 1900 is before anyone alive was born, and a typing mistake otherwise. */
export const FIRST_BIRTH_DATE = "1900-01-01";

/** A real day, such as "1985-05-01", that is not before 1900 or after `today`. */
export const isBirthDate = (value: string, today: string): boolean =>
  isPartialDateValue(value, "day") && value >= FIRST_BIRTH_DATE && value <= today;

/**
 * How many years old someone is on a day, both "YYYY-MM-DD". Someone born on 29 February
 * is a year older on 1 March in the years without that day.
 */
export function ageOn(dateOfBirth: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  const birthdayToCome = today.slice(5) < dateOfBirth.slice(5);
  return birthdayToCome ? years - 1 : years;
}

export const User = z.object({
  id: Uuid,
  email: EmailAddress.nullable(),
  phone: z.string().nullable(),
  firstName: z.string().min(1),
  lastName: z.string().min(1).nullable(),
  dateOfBirth: z.string().nullable(), // ISO date
  sexAtBirth: SexAtBirth.nullable(),
  genderIdentity: z.string().nullable(),
  /** They would rather not say. Then genderIdentity is null. */
  genderDeclined: z.boolean(),
  preferredUnits: z.enum(["imperial", "metric"]).default("imperial"),
  primaryLanguage: z.string().default("en"),
  timezone: z.string().nullable(),
  country: CountryCode.nullable(),
  createdAt: Iso8601,
  updatedAt: Iso8601,
  deletedAt: Iso8601.nullable(),
});
export type User = z.infer<typeof User>;

/** Whether an account can be used. Only a ready one reaches health and family data. */
export const AccountState = z.enum([
  "ready",
  "needs_details",
  "needs_consent",
  "consent_withdrawn",
  /** From 13 to 17, and no guardian has confirmed, or the last one ended it. */
  "needs_guardian",
  "restricted",
]);
export type AccountState = z.infer<typeof AccountState>;

/** That a person agreed to a version of one of our texts, and whether they took it back. */
export const AccountConsent = z.object({
  kind: z.enum(["terms", "health_data", "family_name_age"]),
  version: z.string(),
  acceptedAt: Iso8601,
  withdrawnAt: Iso8601.nullable(),
});
export type AccountConsent = z.infer<typeof AccountConsent>;

export const NewUserInput = User.pick({
  email: true,
  phone: true,
  firstName: true,
  dateOfBirth: true,
  preferredUnits: true,
  primaryLanguage: true,
  timezone: true,
});
export type NewUserInput = z.infer<typeof NewUserInput>;
