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

/** Nobody has a form open that was saved this many changes ago. */
const MOST_DRAFTS = 200;

/**
 * Notes that something changed: the only entry in the audit trail about any of this, and never
 * which question it was, because the trail is permanent. An entry about a relative exists only
 * if there was a cancer, so adding, changing and deleting one look like any change of an answer.
 *
 * It also remembers the number of the saved form, so that one sent again is known, also if its
 * entry was deleted. Only entries about relatives have such forms. So every change adds a
 * number, a random one if there is no form: neither a number nor how many there are says more
 * than the trail.
 */
export async function writeChange(
  audit: AuditService,
  tx: Tx,
  profileId: string,
  { userId, clientIp }: Meta,
  draftId: string = randomUUID(),
): Promise<void> {
  const data = { usedDrafts: [...(await draftsOf(tx, profileId)), draftId].slice(-MOST_DRAFTS) };
  await tx.healthProfile.upsert({
    where: { profileId },
    update: data,
    create: { ...data, profileId },
  });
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

/** The forms that were saved, and the random numbers among them. */
export async function draftsOf(tx: Tx, profileId: string): Promise<string[]> {
  const row = await tx.healthProfile.findUnique({
    where: { profileId },
    select: { usedDrafts: true },
  });
  return row?.usedDrafts ?? [];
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
