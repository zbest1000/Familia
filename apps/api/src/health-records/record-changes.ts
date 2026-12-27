// What all kinds of record share when somebody adds, corrects or deletes one.

import { isDeepStrictEqual } from "node:util";

import { POLICY_VERSION } from "@familia/consent-engine";
import { NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import type { AuditService } from "../audit/audit.service";
import type { UserDbService } from "../common/user-db.service";

type Tx = Prisma.TransactionClient;
export type ReqMeta = { actorUserId: string; clientIp?: string | null };

/** What the audit trail calls each kind, and its table. */
const TABLES = {
  condition: "Condition",
  medication: "Medication",
  allergy: "Allergy",
  immunization: "Immunization",
  encounter: "Encounter",
} as const;
export type RecordKind = keyof typeof TABLES;

// eslint-disable-next-line security/detect-object-injection -- one of the names above
const tableOf = (kind: RecordKind) => Prisma.raw(`"${TABLES[kind]}"`);

/** Another change at the same time waits, so that each knows what the other saved. */
export async function lockRecord(tx: Tx, kind: RecordKind, id: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM ${tableOf(kind)} WHERE id = ${id} FOR UPDATE`;
}

/** The person's own profile, which new records belong to. */
export async function ownProfileId(tx: Tx, userId: string): Promise<string> {
  const profile = await tx.profile.findFirst({
    where: { ownerUserId: userId, kind: "self" },
    select: { id: true },
  });
  if (!profile) throw new NotFoundException("self-profile missing");
  return profile.id;
}

type Kept = { source: string; originalValues: Prisma.JsonValue };

/**
 * What to save with a change of a record that did not come from the person: what the changed
 * fields said before, by their names in the API, and when it was changed. Each field keeps
 * the first value it had. `before` and `after` are the record as the API returns it.
 */
export function keepOriginals(row: Kept, before: object, after: object) {
  if (row.source === "manual") return {};
  const now = new Map(Object.entries(after));
  const changed = Object.entries(before).filter(
    // Whether it is sensitive is the person's own switch, and nothing that the source said.
    ([field, value]) => field !== "sensitivity" && !isDeepStrictEqual(value, now.get(field)),
  );
  if (changed.length === 0) return {};
  const first = (row.originalValues ?? {}) as Prisma.JsonObject;
  return {
    originalValues: { ...Object.fromEntries(changed), ...first } as Prisma.InputJsonObject,
    changedByUserAt: new Date(),
  };
}

/** The audit entry about the person's own record: its ID and kind, and no content. */
export async function writeRecordEntry(
  audit: AuditService,
  tx: Tx,
  what: "created" | "updated" | "deleted",
  record: { kind: RecordKind; id: string; changedKeys?: string[] },
  meta: ReqMeta,
): Promise<void> {
  const { kind, id, changedKeys } = record;
  await audit.write(
    {
      eventType: `record.${what}`,
      subjectId: id,
      actorUserId: meta.actorUserId,
      targetUserId: meta.actorUserId,
      // Never the clinical status: the audit trail is permanent.
      fromState: what === "created" ? null : "saved",
      toState: what === "deleted" ? "removed" : "saved",
      metadata: { kind, ...(changedKeys && { changedKeys }) },
      policyVersion: POLICY_VERSION,
      requestSource: "api",
      clientIp: meta.clientIp ?? null,
    },
    tx,
  );
}

/** Deletes one of the person's own records for good. */
export async function deleteRecord(
  services: { db: UserDbService; audit: AuditService },
  kind: RecordKind,
  id: string,
  meta: ReqMeta,
): Promise<{ ok: true }> {
  return services.db.run(meta.actorUserId, async (tx) => {
    const deleted = await tx.$executeRaw`
      DELETE FROM ${tableOf(kind)} WHERE id = ${id} AND "userId" = ${meta.actorUserId}`;
    if (deleted === 0) throw new NotFoundException();
    await writeRecordEntry(services.audit, tx, "deleted", { kind, id }, meta);
    return { ok: true };
  });
}
