// What all kinds of record share when somebody adds, corrects or deletes one.

import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { POLICY_VERSION } from "@familia/consent-engine";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import type { AuditService } from "../audit/audit.service";
import type { UserDbService } from "../common/user-db.service";
import type { EndsAnswers, NoneStatement } from "@familia/domain";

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

/** The names of the fields that differ. Both are the record as the API returns it. */
export function changedFields(before: object, after: object): string[] {
  const now = new Map(Object.entries(after));
  return Object.entries(before)
    .filter(([field, value]) => !isDeepStrictEqual(value, now.get(field)))
    .map(([field]) => field);
}

type Kept = { source: string; originalValues: Prisma.JsonValue };

/**
 * What to save with a change of a record that did not come from the person: what the changed
 * fields said before, by their names in the API, and when it was changed. Each field keeps
 * the first value it had. `before` is the record as the API returns it.
 */
export function keepOriginals(row: Kept, before: object, changed: string[]) {
  if (row.source === "manual") return {};
  const said = new Map(Object.entries(before));
  // Whether it is sensitive is the person's own switch, so using it does not count as a
  // change. Only "highly sensitive" is kept, because the switch could not bring it back.
  const isChanged = changed.some((field) => field !== "sensitivity");
  const kept = changed.filter(
    (field) => field !== "sensitivity" || said.get(field) === "highly_sensitive",
  );
  if (kept.length === 0) return {};
  const first = (row.originalValues ?? {}) as Prisma.JsonObject;
  const originals = Object.fromEntries(kept.map((field) => [field, said.get(field)]));
  return {
    originalValues: { ...originals, ...first } as Prisma.InputJsonObject,
    ...(isChanged && { changedByUserAt: new Date() }),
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

/** What a new record has besides what was said in it. */
type NewRow = {
  id: string;
  userId: string;
  profileId: string;
  draftId: string | null;
  source: string;
  createdAt: Date;
  updatedAt: Date;
};

type Saved = { id: string; createdAt: Date; updatedAt: Date };

/** How `saveNew` reads and writes the table of one kind. `fields` are what the form says. */
type NewRecord<Row extends Saved> = {
  kind: RecordKind;
  draftId: string | undefined;
  fields: object;
  add: (row: NewRow) => Promise<{ count: number }>;
  find: (where: { userId: string } & ({ id: string } | { draftId: string })) => Promise<Row | null>;
  correct: (id: string, times: { createdAt: Date; updatedAt: Date }) => Promise<Row>;
};

/**
 * Saves a new record of the person, once for each draft. The form may send the same draft
 * again because it never heard the answer. Then it gets the record that is there, with what
 * the form says now. Only if that was changed somewhere else since, nothing is saved, so that
 * an old form can't undo it: 409 `changed_since`.
 */
export async function saveNew<Row extends Saved>(
  audit: AuditService,
  tx: Tx,
  { kind, draftId, fields, add, find, correct }: NewRecord<Row>,
  meta: ReqMeta,
): Promise<Row> {
  const userId = meta.actorUserId;
  const profileId = await ownProfileId(tx, userId);
  const id = randomUUID();
  // The same twice says that nobody has changed it since.
  const now = new Date();
  const times = { createdAt: now, updatedAt: now };
  // If the same draft arrives twice at once, the second waits here for the first.
  const { count } = await add({
    id,
    userId,
    profileId,
    draftId: draftId ?? null,
    source: "manual",
    ...times,
  });
  if (count === 1 || draftId === undefined) {
    await writeRecordEntry(audit, tx, "created", { kind, id }, meta);
    return found(await find({ userId, id }));
  }

  await tx.$queryRaw`
    SELECT 1 FROM ${tableOf(kind)}
    WHERE "userId" = ${userId} AND "draftId" = ${draftId}::uuid FOR UPDATE`;
  const before = found(await find({ userId, draftId }));
  if (changedFields(before, { ...before, ...fields }).length === 0) return before;
  if (before.updatedAt.getTime() !== before.createdAt.getTime()) {
    throw new ConflictException({ error: "changed_since" });
  }
  await writeRecordEntry(audit, tx, "updated", { kind, id: before.id }, meta);
  return correct(before.id, times);
}

function found<Row>(row: Row | null): Row {
  // Removed on another page in the meantime.
  if (!row) throw new ConflictException({ error: "changed_since" });
  return row;
}

/**
 * What the API answers after a record or an entry was saved: with `endedAnswers`, if that ended
 * an answer such as "I have no known allergies". The database ends it. The person learns it
 * here, so call this in the transaction that saved, and return what it returns.
 */
export async function withEndedAnswers<T extends object>(
  tx: Tx,
  saved: T,
): Promise<T & EndsAnswers> {
  const [row] = await tx.$queryRaw<{ keys: NoneStatement[] }[]>`
    SELECT app.take_ended_answers() AS keys`;
  return row && row.keys.length > 0 ? { ...saved, endedAnswers: row.keys } : saved;
}

/** Refuses to delete unless the request says, with `?permanent=true`, that it is for good. */
export function assertPermanent(permanent: unknown): void {
  if (permanent !== "true") throw new BadRequestException({ error: "permanent_required" });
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
