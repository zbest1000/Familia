import { ucumOf } from "@familia/domain";
import { Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { ConsentService } from "../consent/consent.service";

import { auditedRead } from "./audited-read";
import { NewLabResultDto, UpdateLabResultDto } from "./dto";
import { NO_CODE, sensitivityToSave, stripUndef } from "./partial-change";
import {
  assertSameVersion,
  changedFields,
  deleteRecord,
  keepOriginals,
  lockRecord,
  nextVersion,
  type ReqMeta,
  saveNew,
  writeRecordEntry,
} from "./record-changes";
import { checkLabResultDate } from "./record-dates";
import {
  LAB_RESULT_SELECT,
  ORIGINALS,
  toLabResult,
  sensitiveLast,
  withOriginals,
} from "./record-rows";
import { toStoredDate } from "./stored-date";

@Injectable()
export class LabResultsService {
  constructor(
    private readonly db: UserDbService,
    private readonly consent: ConsentService,
    private readonly audit: AuditService,
  ) {}

  async list(targetUserId: string, meta: ReqMeta) {
    return this.readAs(meta, targetUserId, async (tx) => {
      const rows = await tx.labResult.findMany({
        where: { userId: targetUserId },
        orderBy: [{ takenOn: { sort: "desc", nulls: "last" } }, { name: "asc" }],
        select: LAB_RESULT_SELECT,
      });
      return sensitiveLast(rows.map(toLabResult));
    });
  }

  async getById(id: string, meta: ReqMeta) {
    return this.readAs(meta, meta.actorUserId, async (tx) => {
      const row = await tx.labResult.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...LAB_RESULT_SELECT, ...ORIGINALS },
      });
      if (!row) throw new NotFoundException();
      return withOriginals(toLabResult(row), row);
    });
  }

  /** Adds one to the person's own records. */
  async create(dto: NewLabResultDto, meta: ReqMeta) {
    checkLabResultDate(dto, Object.keys(dto));
    return this.db.run(meta.actorUserId, async (tx) => {
      const takenOn = toStoredDate(dto.takenOn ?? null);
      const fields = {
        name: dto.name,
        codeSystem: dto.codeSystem ?? null,
        code: dto.code ?? null,
        status: dto.status,
        value: dto.value ?? null,
        unit: dto.unit ?? null,
        unitCode: ucumOf(dto.unit),
        referenceRange: dto.referenceRange ?? null,
        flag: dto.flag ?? null,
        takenOn: takenOn.date,
        takenOnPrecision: takenOn.precision,
        performedBy: dto.performedBy ?? null,
        panel: dto.panel ?? null,
        panelCodeSystem: dto.panelCodeSystem ?? null,
        panelCode: dto.panelCode ?? null,
        notes: dto.notes ?? null,
        sensitivity: dto.sensitivity ?? "standard",
        sensitivityChosen: dto.sensitivity !== undefined,
      };
      const saved = await saveNew(
        this.audit,
        tx,
        {
          kind: "labResult",
          draftId: dto.draftId,
          fields,
          add: (row) =>
            tx.labResult.createMany({ data: { ...row, ...fields }, skipDuplicates: true }),
          find: (where) => tx.labResult.findFirst({ where, select: LAB_RESULT_SELECT }),
        },
        meta,
      );
      return toLabResult(saved);
    });
  }

  async update(id: string, dto: UpdateLabResultDto, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      await lockRecord(tx, "labResult", id);
      const existing = await tx.labResult.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...LAB_RESULT_SELECT, ...ORIGINALS },
      });
      if (!existing) throw new NotFoundException();
      const before = toLabResult(existing);
      assertSameVersion(dto.ifUpdatedAt, existing, before);

      const takenOn = toStoredDate(dto.takenOn);
      const data = {
        ...(dto.name !== undefined && dto.name !== existing.name && NO_CODE),
        ...(dto.panel !== undefined &&
          dto.panel !== existing.panel && { panelCode: null, panelCodeSystem: null }),
        // The code of a source can be for a unit that we don't know.
        ...(dto.unit !== undefined && dto.unit !== existing.unit && { unitCode: ucumOf(dto.unit) }),
        ...stripUndef({
          name: dto.name,
          codeSystem: dto.codeSystem,
          code: dto.code,
          status: dto.status,
          value: dto.value,
          unit: dto.unit,
          referenceRange: dto.referenceRange,
          flag: dto.flag,
          takenOn: takenOn.date,
          takenOnPrecision: takenOn.precision,
          performedBy: dto.performedBy,
          panel: dto.panel,
          panelCodeSystem: dto.panelCodeSystem,
          panelCode: dto.panelCode,
          notes: dto.notes,
          ...sensitivityToSave(dto.sensitivity, existing),
        }),
      };
      const after = toLabResult({ ...existing, ...data });
      const changed = changedFields(before, after);
      checkLabResultDate(after, changed);
      const updated = await tx.labResult.update({
        where: { id },
        select: LAB_RESULT_SELECT,
        data: {
          ...data,
          ...keepOriginals(existing, before, changed),
          updatedAt: nextVersion(existing),
        },
      });

      await writeRecordEntry(
        this.audit,
        tx,
        "updated",
        { kind: "labResult", id, changedKeys: changed },
        meta,
      );
      return toLabResult(updated);
    });
  }

  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return deleteRecord({ db: this.db, audit: this.audit }, "labResult", id, meta);
  }

  private readAs<T>(meta: ReqMeta, target: string, read: (tx: ReadTx) => Promise<T>): Promise<T> {
    const args = {
      scope: "labs" as const,
      actor: meta.actorUserId,
      target,
      ip: meta.clientIp,
    };
    return auditedRead({ db: this.db, consent: this.consent, audit: this.audit }, args, read);
  }
}
