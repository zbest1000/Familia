import { Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { ConsentService } from "../consent/consent.service";

import { auditedRead } from "./audited-read";
import { NewAllergyDto, UpdateAllergyDto } from "./dto";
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
  withEndedAnswers,
  writeRecordEntry,
} from "./record-changes";
import { ALLERGY_SELECT, ORIGINALS, toAllergy, sensitiveLast, withOriginals } from "./record-rows";
import { toStoredDate } from "./stored-date";

@Injectable()
export class AllergiesService {
  constructor(
    private readonly db: UserDbService,
    private readonly consent: ConsentService,
    private readonly audit: AuditService,
  ) {}

  async list(targetUserId: string, meta: ReqMeta) {
    return this.readAs(meta, targetUserId, async (tx) => {
      const rows = await tx.allergy.findMany({
        where: { userId: targetUserId },
        orderBy: [{ status: "asc" }, { allergen: "asc" }],
        select: ALLERGY_SELECT,
      });
      return sensitiveLast(rows.map(toAllergy));
    });
  }

  async getById(id: string, meta: ReqMeta) {
    return this.readAs(meta, meta.actorUserId, async (tx) => {
      const row = await tx.allergy.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...ALLERGY_SELECT, ...ORIGINALS },
      });
      if (!row) throw new NotFoundException();
      return withOriginals(toAllergy(row), row);
    });
  }

  /** Adds one to the person's own records. */
  async create(dto: NewAllergyDto, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      const firstObserved = toStoredDate(dto.firstObserved ?? null);
      const fields = {
        allergen: dto.allergen,
        allergyType: dto.allergyType,
        codeSystem: dto.codeSystem ?? null,
        code: dto.code ?? null,
        status: dto.status,
        reaction: dto.reaction ?? null,
        severity: dto.severity ?? null,
        firstObserved: firstObserved.date,
        firstObservedPrecision: firstObserved.precision,
        notes: dto.notes ?? null,
        sensitivity: dto.sensitivity ?? "standard",
        sensitivityChosen: dto.sensitivity !== undefined,
      };
      const saved = await saveNew(
        this.audit,
        tx,
        {
          kind: "allergy",
          draftId: dto.draftId,
          fields,
          add: (row) =>
            tx.allergy.createMany({ data: { ...row, ...fields }, skipDuplicates: true }),
          find: (where) => tx.allergy.findFirst({ where, select: ALLERGY_SELECT }),
        },
        meta,
      );
      return withEndedAnswers(tx, toAllergy(saved));
    });
  }

  async update(id: string, dto: UpdateAllergyDto, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      await lockRecord(tx, "allergy", id);
      const existing = await tx.allergy.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...ALLERGY_SELECT, ...ORIGINALS },
      });
      if (!existing) throw new NotFoundException();
      const before = toAllergy(existing);
      assertSameVersion(dto.ifUpdatedAt, existing, before);

      const firstObserved = toStoredDate(dto.firstObserved);
      const data = {
        ...(dto.allergen !== undefined && dto.allergen !== existing.allergen && NO_CODE),
        ...stripUndef({
          allergen: dto.allergen,
          allergyType: dto.allergyType,
          codeSystem: dto.codeSystem,
          code: dto.code,
          status: dto.status,
          reaction: dto.reaction,
          severity: dto.severity,
          firstObserved: firstObserved.date,
          firstObservedPrecision: firstObserved.precision,
          notes: dto.notes,
          ...sensitivityToSave(dto.sensitivity, existing),
        }),
      };
      const after = toAllergy({ ...existing, ...data });
      const changed = changedFields(before, after);
      const updated = await tx.allergy.update({
        where: { id },
        select: ALLERGY_SELECT,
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
        { kind: "allergy", id, changedKeys: changed },
        meta,
      );
      return withEndedAnswers(tx, toAllergy(updated));
    });
  }

  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return deleteRecord({ db: this.db, audit: this.audit }, "allergy", id, meta);
  }

  private readAs<T>(meta: ReqMeta, target: string, read: (tx: ReadTx) => Promise<T>): Promise<T> {
    const args = {
      scope: "allergies" as const,
      actor: meta.actorUserId,
      target,
      ip: meta.clientIp,
    };
    return auditedRead({ db: this.db, consent: this.consent, audit: this.audit }, args, read);
  }
}
