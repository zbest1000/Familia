import { GUARDIAN_STATEMENT, GuardianRelationship } from "@familia/domain";
import { z } from "zod";

/** What comes after the # in a link. One that can't be right is like an old one: no link's. */
const LinkToken = z.string().max(200).catch("");

export const PreviewGuardianDto = z.object({ token: LinkToken });

/** Strict, so that nobody believes they said anything else. */
export const ConfirmGuardianDto = z.strictObject({
  token: LinkToken,
  relationship: GuardianRelationship,
  /** The version of the statement that they were shown and said yes to. */
  statement: z.string().max(40),
});
export type ConfirmGuardianDto = z.infer<typeof ConfirmGuardianDto>;

export const isNewestStatement = (version: string): boolean => version === GUARDIAN_STATEMENT;
