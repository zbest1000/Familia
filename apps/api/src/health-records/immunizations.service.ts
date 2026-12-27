import { Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { ConsentService } from "../consent/consent.service";

import { auditedRead } from "./audited-read";
import { NewImmunizationDto, UpdateImmunizationDto } from "./dto";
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
import { checkImmunizationDate } from "./record-dates";
import {
  IMMUNIZATION_SELECT,
  ORIGINALS,
  toImmunization,
  sensitiveLast,
  withOriginals,
} from "./record-rows";
import { toStoredDate } from "./stored-date";

@Injectable()
export class ImmunizationsService {
  constructor(
    private readonly db: UserDbService,
    private readonly consent: ConsentService,
    private readonly audit: AuditService,
  ) {}

  async list(targetUserId: string, meta: ReqMeta) {
    return this.readAs(meta, targetUserId, async (tx) => {
      const rows = await tx.immunization.findMany({
        where: { userId: targetUserId },
        orderBy: [{ administeredAt: { sort: "desc", nulls: "last" } }, { name: "asc" }],
        select: IMMUNIZATION_SELECT,
      });
      return sensitiveLast(rows.map(toImmunization));
    });
  }

  async getById(id: string, meta: ReqMeta) {
    return this.readAs(meta, meta.actorUserId, async (tx) => {
      const row = await tx.immunization.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...IMMUNIZATION_SELECT, ...ORIGINALS },
      });
      if (!row) throw new NotFoundException();
      return withOriginals(toImmunization(row), row);
    });
  }

  /** Adds one to the person's own records. */
  async create(dto: NewImmunizationDto, meta: ReqMeta) {
    checkImmunizationDate(dto, Object.keys(dto));
    return this.db.run(meta.actorUserId, async (tx) => {
      const administeredAt = toStoredDate(dto.administeredAt ?? null);
      const fields = {
        name: dto.name,
        codeSystem: dto.codeSystem ?? null,
        code: dto.code ?? null,
        status: dto.status,
        administeredAt: administeredAt.date,
        administeredAtPrecision: administeredAt.precision,
        lotNumber: dto.lotNumber ?? null,
        notes: dto.notes ?? null,
        sensitivity: dto.sensitivity ?? "standard",
        sensitivityChosen: dto.sensitivity !== undefined,
      };
      const saved = await saveNew(
        this.audit,
        tx,
        {
          kind: "immunization",
          draftId: dto.draftId,
          fields,
          add: (row) =>
            tx.immunization.createMany({ data: { ...row, ...fields }, skipDuplicates: true }),
          find: (where) => tx.immunization.findFirst({ where, select: IMMUNIZATION_SELECT }),
        },
        meta,
      );
      return toImmunization(saved);
    });
  }

  async update(id: string, dto: UpdateImmunizationDto, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      await lockRecord(tx, "immunization", id);
      const existing = await tx.immunization.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...IMMUNIZATION_SELECT, ...ORIGINALS },
      });
      if (!existing) throw new NotFoundException();
      const before = toImmunization(existing);
      assertSameVersion(dto.ifUpdatedAt, existing, before);

      const administeredAt = toStoredDate(dto.administeredAt);
      const data = {
        ...(dto.name !== undefined && dto.name !== existing.name && NO_CODE),
        ...stripUndef({
          name: dto.name,
          codeSystem: dto.codeSystem,
          code: dto.code,
          status: dto.status,
          administeredAt: administeredAt.date,
          administeredAtPrecision: administeredAt.precision,
          lotNumber: dto.lotNumber,
          notes: dto.notes,
          ...sensitivityToSave(dto.sensitivity, existing),
        }),
      };
      const after = toImmunization({ ...existing, ...data });
      const changed = changedFields(before, after);
      checkImmunizationDate(after, changed);
      const updated = await tx.immunization.update({
        where: { id },
        select: IMMUNIZATION_SELECT,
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
        { kind: "immunization", id, changedKeys: changed },
        meta,
      );
      return toImmunization(updated);
    });
  }

  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return deleteRecord({ db: this.db, audit: this.audit }, "immunization", id, meta);
  }

  private readAs<T>(meta: ReqMeta, target: string, read: (tx: ReadTx) => Promise<T>): Promise<T> {
    const args = {
      scope: "immunizations" as const,
      actor: meta.actorUserId,
      target,
      ip: meta.clientIp,
    };
    return auditedRead({ db: this.db, consent: this.consent, audit: this.audit }, args, read);
  }
}
