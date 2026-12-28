// The records that came from another system and that the person has not checked yet.
// Allergies come first, and then what we may have understood wrongly.

import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import {
  assertSameVersion,
  lockRecord,
  nextVersion,
  writeRecordEntry,
} from "../health-records/record-changes";
import { ORIGINALS, withOriginals } from "../health-records/record-rows";

import { importKind, KIND_NAMES, type KindName, tableOf } from "./import-kinds";
import { doubtsOf } from "./read-resource";
import { ConnectSystems } from "./systems";

import type { ReqMeta } from "../health-records/record-changes";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

const PENDING = "fhir_import_pending";
/** On one page. The next ones follow as these are checked. */
const MOST_SHOWN = 100;

type Row = Record<string, unknown> & {
  id: string;
  updatedAt: Date;
  originalValues: Prisma.JsonValue;
  fhirOriginal: object | null;
  hasImportDoubts: boolean | null;
  sourceSystem: string | null;
};

type Waiting = {
  kind: KindName;
  /** As the API returns one in a list. */
  record: object;
  /** What people know the system as. Null if it is no longer in the settings. */
  system: string | null;
  hasDoubts: boolean;
};

@Injectable()
export class CheckService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    private readonly systems: ConnectSystems,
  ) {}

  async list({ actorUserId: userId, clientIp }: ReqMeta) {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "to_check" }, clientIp, tx);
      return this.waiting(tx as Tx, userId);
    });
  }

  private async waiting(tx: Tx, userId: string): Promise<{ items: Waiting[]; total: number }> {
    const items: Waiting[] = [];
    let total = 0;
    for (const kind of KIND_NAMES) {
      const spec = importKind(kind);
      const where = { userId, source: PENDING };
      total += await tableOf(tx, kind).count({ where });
      const rows = (await tableOf(tx, kind).findMany({
        ...{ where, orderBy: IN_ORDER, take: MOST_SHOWN },
        select: { ...spec.select, hasImportDoubts: true },
      })) as Row[];
      for (const { hasImportDoubts, ...row } of rows) {
        items.push({
          kind,
          record: spec.toRecord(row as never),
          system: this.systems.nameOfServer(row.sourceSystem),
          hasDoubts: hasImportDoubts !== false,
        });
      }
    }
    return { items: byPlace(items).slice(0, MOST_SHOWN), total };
  }

  /** The first of the others, as the list has them. Only their IDs, not what they say. */
  private async nextAfter(tx: Tx, id: string, userId: string) {
    const first: { kind: KindName; id: string; hasDoubts: boolean }[] = [];
    for (const kind of KIND_NAMES) {
      const row = await tableOf(tx, kind).findFirst({
        where: { userId, source: PENDING, id: { not: id } },
        orderBy: IN_ORDER,
        select: { id: true, hasImportDoubts: true },
      });
      if (row) first.push({ kind, id: row.id, hasDoubts: row.hasImportDoubts !== false });
    }
    const [next] = byPlace(first);
    return next ? { kind: next.kind, id: next.id } : null;
  }

  /** What we understood, beside what the system sent. */
  async get(kind: KindName, id: string, { actorUserId: userId, clientIp }: ReqMeta) {
    return this.db.read(userId, async (tx) => {
      const row = await findWaiting(tx as Tx, kind, id, userId);
      await this.audit.writeOwnRead(userId, { kind: "to_check", subjectId: id }, clientIp, tx);
      return {
        kind,
        record: recordOf(kind, row),
        system: this.systems.nameOfServer(row.sourceSystem),
        ...doubtsOf(kind, row.fhirOriginal ?? {}),
        next: await this.nextAfter(tx as Tx, id, userId),
      };
    });
  }

  /** The person says that it is right. From now on it counts like any record of theirs. */
  async confirm(
    kind: KindName,
    id: string,
    { ifUpdatedAt }: { ifUpdatedAt: string },
    meta: ReqMeta,
  ): Promise<{ ok: true }> {
    const { actorUserId: userId } = meta;
    await this.db.run(userId, async (tx) => {
      await lockRecord(tx, importKind(kind).kind, id);
      const row = await findWaiting(tx, kind, id, userId);
      assertSameVersion(ifUpdatedAt, row, recordOf(kind, row));
      // Nobody can make a record right that the system itself has taken back.
      if (doubtsOf(kind, row.fhirOriginal ?? {}).isWithdrawn) {
        throw new ConflictException({ error: "withdrawn" });
      }
      await tableOf(tx, kind).updateMany({
        where: { id, userId },
        data: { source: "fhir_import", updatedAt: nextVersion(row) },
      });
      const record = { kind: importKind(kind).kind, id, changedKeys: ["source"] };
      await writeRecordEntry(this.audit, tx, "updated", record, meta);
    });
    return { ok: true };
  }
}

/** Of one kind: the doubtful ones first, and any of which we don't know it. */
const IN_ORDER = [
  { hasImportDoubts: { sort: "desc", nulls: "first" } },
  { createdAt: "asc" },
  { id: "asc" },
];

/** Allergies, then the doubtful ones of the rest. Otherwise they stay in the order they have. */
function byPlace<T extends { kind: KindName; hasDoubts: boolean }>(all: T[]): T[] {
  const place = ({ kind, hasDoubts }: T) => (kind === "allergies" ? 0 : hasDoubts ? 1 : 2);
  return all.sort((a, b) => place(a) - place(b));
}

async function findWaiting(tx: Tx, kind: KindName, id: string, userId: string): Promise<Row> {
  const row = await tableOf(tx, kind).findFirst({
    where: { id, userId, source: PENDING },
    select: { ...importKind(kind).select, ...ORIGINALS, fhirOriginal: true },
  });
  if (!row) throw new NotFoundException();
  return row as Row;
}

/** The original is shown in words instead: see `doubtsOf`. */
function recordOf(kind: KindName, { fhirOriginal: _, ...row }: Row) {
  return withOriginals(importKind(kind).toRecord(row as never), row);
}
