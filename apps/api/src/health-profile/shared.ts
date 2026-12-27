import { randomUUID } from "node:crypto";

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

/**
 * The only entry about any of this, and never which question it was: the audit trail is
 * permanent. An entry about a relative exists only if there was a cancer, so adding, changing
 * and deleting one look like any change of an answer.
 */
export async function writeChange(
  audit: AuditService,
  tx: Tx,
  profileId: string,
  { userId, clientIp }: Meta,
): Promise<void> {
  await audit.write(
    {
      eventType: "record.updated",
      subjectId: profileId,
      actorUserId: userId,
      targetUserId: userId,
      fromState: "saved",
      toState: "saved",
      metadata: { kind: "health_profile" },
      policyVersion: POLICY_VERSION,
      requestSource: "api",
      clientIp,
    },
    tx,
  );
}

/** Nobody has a form open that was saved this many changes ago. */
const MOST_DRAFTS = 200;

/**
 * The numbers of saved forms, so that one sent again is known, also if its entry was deleted.
 * Only entries about relatives have such forms, so a number alone would say that there was a
 * cancer. Every change of an answer therefore adds one too, at random.
 */
export const withDraft = (used: string[] = [], draftId: string = randomUUID()): string[] =>
  [...used, draftId].slice(-MOST_DRAFTS);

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
