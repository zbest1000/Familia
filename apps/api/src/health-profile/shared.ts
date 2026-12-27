// What the answers and the family history have in common.

import { POLICY_VERSION } from "@familia/consent-engine";

import { ownProfileId } from "../health-records/record-changes";

import type { AuditService } from "../audit/audit.service";
import type { FamilyHistoryInput } from "@familia/domain";
import type { FamilyHistoryEntry, Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;
export type Meta = { userId: string; clientIp: string | null };

/**
 * The person's own profile. Nobody else changes their answers until this is saved, and no
 * record of theirs becomes current: the database takes the same lock for that.
 */
export async function lockOwnProfile(tx: Tx, userId: string): Promise<string> {
  const id = await ownProfileId(tx, userId);
  await tx.$queryRaw`SELECT 1 FROM "Profile" WHERE id = ${id} FOR NO KEY UPDATE`;
  return id;
}

/** Never which question it was, and nothing of the answer: the audit trail is permanent. */
export async function writeEntry(
  audit: AuditService,
  tx: Tx,
  what: "created" | "updated" | "deleted",
  about: { kind: "health_profile" | "family_history"; id: string },
  { userId, clientIp }: Meta,
): Promise<void> {
  await audit.write(
    {
      eventType: `record.${what}`,
      subjectId: about.id,
      actorUserId: userId,
      targetUserId: userId,
      fromState: what === "created" ? null : "saved",
      toState: what === "deleted" ? "removed" : "saved",
      metadata: { kind: about.kind },
      policyVersion: POLICY_VERSION,
      requestSource: "api",
      clientIp,
    },
    tx,
  );
}

type Age = FamilyHistoryInput["ageAtDiagnosis"];

/** An age and the reasons for having none are in two columns. */
export const toAgeColumns = (age: Age) =>
  typeof age === "string"
    ? { ageAtDiagnosis: null, ageNotGiven: age }
    : { ageAtDiagnosis: age, ageNotGiven: null };

/** An entry as the API returns it. */
export function toEntry(row: FamilyHistoryEntry) {
  const { ageNotGiven, draftId: _draftId, ...entry } = row;
  return { ...entry, ageAtDiagnosis: (ageNotGiven ?? entry.ageAtDiagnosis) as Age };
}
