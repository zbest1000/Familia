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
import { doubtsOf, hasDoubts } from "./read-resource";
import { ConnectSystems } from "./systems";

import type { ReadTx } from "../common/user-db.service";
import type { ReqMeta } from "../health-records/record-changes";
import type { Prisma } from "@prisma/client";

const PENDING = "fhir_import_pending";
/** On one page. The next ones follow as these are checked. */
const MOST_SHOWN = 100;
const MOST_OF_A_KIND = 500;

type Row = Record<string, unknown> & {
  id: string;
  updatedAt: Date;
  originalValues: Prisma.JsonValue;
  fhirOriginal: object | null;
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
      const all = await this.waiting(tx, userId);
      return { items: all.slice(0, MOST_SHOWN), total: all.length };
    });
  }

  private async waiting(tx: ReadTx, userId: string): Promise<Waiting[]> {
    const all: Waiting[] = [];
    for (const kind of KIND_NAMES) {
      const spec = importKind(kind);
      const rows = (await tableOf(tx as Prisma.TransactionClient, kind).findMany({
        where: { userId, source: PENDING },
        select: { ...spec.select, fhirOriginal: true },
        orderBy: { createdAt: "asc" },
        take: MOST_OF_A_KIND,
      })) as Row[];
      for (const { fhirOriginal, ...row } of rows) {
        all.push({
          kind,
          record: spec.toRecord(row as never),
          system: this.systems.nameOfServer(row.sourceSystem),
          hasDoubts: hasDoubts(doubtsOf(kind, fhirOriginal ?? {})),
        });
      }
    }
    // Stable, so they stay in the order of the kinds.
    const place = (one: Waiting) =>
      one.kind === "allergies" ? (one.hasDoubts ? 0 : 1) : one.hasDoubts ? 2 : 3;
    return all.sort((a, b) => place(a) - place(b));
  }

  /** What we understood, beside what the system sent. */
  async get(kind: KindName, id: string, { actorUserId: userId, clientIp }: ReqMeta) {
    return this.db.read(userId, async (tx) => {
      const row = await findWaiting(tx as Prisma.TransactionClient, kind, id, userId);
      await this.audit.writeOwnRead(userId, { kind: "to_check", subjectId: id }, clientIp, tx);
      const next = (await this.waiting(tx, userId)).find(
        (one) => (one.record as { id: string }).id !== id,
      );
      return {
        kind,
        record: recordOf(kind, row),
        system: this.systems.nameOfServer(row.sourceSystem),
        ...doubtsOf(kind, row.fhirOriginal ?? {}),
        next: next ? { kind: next.kind, id: (next.record as { id: string }).id } : null,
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

async function findWaiting(
  tx: Prisma.TransactionClient,
  kind: KindName,
  id: string,
  userId: string,
): Promise<Row> {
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
