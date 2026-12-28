import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { ConsentService } from "../consent/consent.service";

import { auditedRead } from "./audited-read";
import { NewConditionDto, UpdateConditionDto } from "./dto";
import { endWhenBack, endWhenOver, NO_CODE, sensitivityToSave, stripUndef } from "./partial-change";
import {
  assertSameVersion,
  changedFields,
  deleteRecord,
  keepOriginals,
  lockRecord,
  nextVersion,
  type ReqMeta,
  saveNew,
  withEndedAnswers,
  writeRecordEntry,
} from "./record-changes";
import { checkConditionDates } from "./record-dates";
import {
  CONDITION_SELECT,
  ORIGINALS,
  toCondition,
  sensitiveLast,
  withOriginals,
} from "./record-rows";
import { toStoredDate } from "./stored-date";

@Injectable()
export class ConditionsService {
  constructor(
    private readonly db: UserDbService,
    private readonly consent: ConsentService,
    private readonly audit: AuditService,
  ) {}

  async list(targetUserId: string, meta: ReqMeta) {
    return this.readAs(meta, targetUserId, async (tx) => {
      const rows = await tx.condition.findMany({
        where: { userId: targetUserId },
        orderBy: [{ status: "asc" }, { name: "asc" }],
        select: CONDITION_SELECT,
      });
      return sensitiveLast(rows.map(toCondition));
    });
  }

  async getById(id: string, meta: ReqMeta) {
    return this.readAs(meta, meta.actorUserId, async (tx) => {
      const row = await tx.condition.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...CONDITION_SELECT, ...ORIGINALS },
      });
      if (!row) throw new NotFoundException();
      return withOriginals(toCondition(row), row);
    });
  }

  async create(targetUserId: string, dto: NewConditionDto, meta: ReqMeta) {
    if (meta.actorUserId !== targetUserId) {
      throw new ForbiddenException("you can only add records to your own profile");
    }
    checkConditionDates(dto, Object.keys(dto));
    return this.db.run(meta.actorUserId, async (tx) => {
      const onset = toStoredDate(dto.onset ?? null);
      const resolved = toStoredDate(dto.resolved ?? null);
      const fields = {
        name: dto.name,
        codeSystem: dto.codeSystem ?? null,
        code: dto.code ?? null,
        status: dto.status,
        onsetDate: onset.date,
        onsetDatePrecision: onset.precision,
        resolvedDate: resolved.date,
        resolvedDatePrecision: resolved.precision,
        severity: dto.severity ?? null,
        notes: dto.notes ?? null,
        sensitivity: dto.sensitivity ?? "standard",
        sensitivityChosen: dto.sensitivity !== undefined,
      };
      const saved = await saveNew(
        this.audit,
        tx,
        {
          kind: "condition",
          draftId: dto.draftId,
          fields,
          add: (row) =>
            tx.condition.createMany({ data: { ...row, ...fields }, skipDuplicates: true }),
          find: (where) => tx.condition.findFirst({ where, select: CONDITION_SELECT }),
        },
        meta,
      );
      return withEndedAnswers(tx, toCondition(saved));
    });
  }

  async update(id: string, dto: UpdateConditionDto, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      await lockRecord(tx, "condition", id);
      const existing = await tx.condition.findUnique({
        where: { id },
        select: { ...CONDITION_SELECT, ...ORIGINALS },
      });
      if (!existing) throw new NotFoundException();
      if (existing.userId !== meta.actorUserId) {
        throw new ForbiddenException("you can only edit your own records");
      }
      const before = toCondition(existing);
      assertSameVersion(dto.ifUpdatedAt, existing, before);
      const onset = toStoredDate(dto.onset);
      const resolved = toStoredDate(dto.resolved);
      const newStatus = dto.status !== existing.status && dto.status;
      const outdatedEnd =
        (newStatus === "active" && endWhenBack(existing.resolvedDate)) ||
        (newStatus === "resolved" && endWhenOver(existing.resolvedDate, existing.onsetDate));
      const data = {
        // What no longer fits once this is saved
        ...(dto.name !== undefined && dto.name !== existing.name && NO_CODE),
        ...(outdatedEnd && {
          resolvedDate: outdatedEnd.date,
          resolvedDatePrecision: outdatedEnd.precision,
        }),
        ...stripUndef({
          name: dto.name,
          codeSystem: dto.codeSystem,
          code: dto.code,
          status: dto.status,
          onsetDate: onset.date,
          onsetDatePrecision: onset.precision,
          resolvedDate: resolved.date,
          resolvedDatePrecision: resolved.precision,
          severity: dto.severity,
          notes: dto.notes,
          ...sensitivityToSave(dto.sensitivity, existing),
        }),
      };
      const after = toCondition({ ...existing, ...data });
      const changed = changedFields(before, after);
      checkConditionDates(after, changed);
      const updated = await tx.condition.update({
        where: { id },
        select: CONDITION_SELECT,
        data: {
          ...data,
          ...keepOriginals(existing, before, changed),
          updatedAt: nextVersion(existing),
        },
      });

      const changedKeys = changed.map(toAuditKey);
      await writeRecordEntry(
        this.audit,
        tx,
        "updated",
        { kind: "condition", id, changedKeys },
        meta,
      );
      return withEndedAnswers(tx, toCondition(updated));
    });
  }

  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return deleteRecord({ db: this.db, audit: this.audit }, "condition", id, meta);
  }

  private readAs<T>(meta: ReqMeta, target: string, read: (tx: ReadTx) => Promise<T>): Promise<T> {
    const args = {
      scope: "conditions" as const,
      actor: meta.actorUserId,
      target,
      ip: meta.clientIp,
    };
    return auditedRead({ db: this.db, consent: this.consent, audit: this.audit }, args, read);
  }
}

// The trail names dates by their column. "resolved" alone would read as a status.
function toAuditKey(key: string): string {
  return key === "onset" || key === "resolved" ? `${key}Date` : key;
}
