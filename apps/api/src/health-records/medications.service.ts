import { isTakenNow } from "@familia/domain";
import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { ConsentService } from "../consent/consent.service";
import { endSchedule, knownZone } from "../medication-day/schedules";

import { auditedRead } from "./audited-read";
import { doseToSave } from "./dose";
import { NewMedicationDto, UpdateMedicationDto } from "./dto";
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
import { checkMedicationDates } from "./record-dates";
import {
  MEDICATION_SELECT,
  ORIGINALS,
  toMedication,
  sensitiveLast,
  withOriginals,
} from "./record-rows";
import { toStoredDate } from "./stored-date";

@Injectable()
export class MedicationsService {
  constructor(
    private readonly db: UserDbService,
    private readonly consent: ConsentService,
    private readonly audit: AuditService,
  ) {}

  async list(targetUserId: string, meta: ReqMeta) {
    return this.readAs(meta, targetUserId, async (tx) => {
      const rows = await tx.medication.findMany({
        where: { userId: targetUserId },
        orderBy: [{ status: "asc" }, { name: "asc" }],
        select: MEDICATION_SELECT,
      });
      return sensitiveLast(rows.map(toMedication));
    });
  }

  async getById(id: string, meta: ReqMeta) {
    return this.readAs(meta, meta.actorUserId, async (tx) => {
      const row = await tx.medication.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...MEDICATION_SELECT, ...ORIGINALS },
      });
      if (!row) throw new NotFoundException();
      return withOriginals(toMedication(row), row);
    });
  }

  async create(targetUserId: string, dto: NewMedicationDto, meta: ReqMeta) {
    if (meta.actorUserId !== targetUserId) {
      throw new ForbiddenException("you can only add records to your own profile");
    }
    checkMedicationDates(dto, Object.keys(dto));
    return this.db.run(meta.actorUserId, async (tx) => {
      const startDate = toStoredDate(dto.startDate ?? null);
      const stopDate = toStoredDate(dto.stopDate ?? null);
      const fields = {
        name: dto.name,
        genericName: dto.genericName ?? null,
        codeSystem: dto.codeSystem ?? null,
        code: dto.code ?? null,
        doseText: null,
        ...doseToSave(dto),
        route: dto.route ?? null,
        frequencyText: dto.frequencyText ?? null,
        status: dto.status,
        startDate: startDate.date,
        startDatePrecision: startDate.precision,
        stopDate: stopDate.date,
        stopDatePrecision: stopDate.precision,
        prescriber: dto.prescriber ?? null,
        pharmacy: dto.pharmacy ?? null,
        reason: dto.reason ?? null,
        notes: dto.notes ?? null,
        sensitivity: dto.sensitivity ?? "standard",
        sensitivityChosen: dto.sensitivity !== undefined,
      };
      const saved = await saveNew(
        this.audit,
        tx,
        {
          kind: "medication",
          draftId: dto.draftId,
          fields,
          add: (row) =>
            tx.medication.createMany({ data: { ...row, ...fields }, skipDuplicates: true }),
          find: (where) => tx.medication.findFirst({ where, select: MEDICATION_SELECT }),
        },
        meta,
      );
      return withEndedAnswers(tx, toMedication(saved));
    });
  }

  async update(id: string, dto: UpdateMedicationDto, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      await lockRecord(tx, "medication", id);
      const existing = await tx.medication.findUnique({
        where: { id },
        select: { ...MEDICATION_SELECT, ...ORIGINALS },
      });
      if (!existing) throw new NotFoundException();
      if (existing.userId !== meta.actorUserId) {
        throw new ForbiddenException("you can only edit your own records");
      }
      const before = toMedication(existing);
      assertSameVersion(dto.ifUpdatedAt, existing, before);

      const startDate = toStoredDate(dto.startDate);
      const stopDate = toStoredDate(dto.stopDate);
      const data = {
        ...outdatedBy(dto, existing),
        ...stripUndef({
          name: dto.name,
          genericName: dto.genericName,
          codeSystem: dto.codeSystem,
          code: dto.code,
          ...doseToSave(dto, existing),
          route: dto.route,
          frequencyText: dto.frequencyText,
          status: dto.status,
          startDate: startDate.date,
          startDatePrecision: startDate.precision,
          stopDate: stopDate.date,
          stopDatePrecision: stopDate.precision,
          prescriber: dto.prescriber,
          pharmacy: dto.pharmacy,
          reason: dto.reason,
          notes: dto.notes,
          ...sensitivityToSave(dto.sensitivity, existing),
        }),
      };
      const after = toMedication({ ...existing, ...data });
      const changed = changedFields(before, after);
      checkMedicationDates(after, changed);
      if (!isTakenNow(after.status)) {
        const { actorUserId: userId } = meta;
        const endedTimeZone = await knownZone(tx, { userId, timeZone: dto.timeZone });
        await endSchedule(tx, id, { endedAt: new Date(), endedTimeZone });
      }
      const updated = await tx.medication.update({
        where: { id },
        select: MEDICATION_SELECT,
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
        { kind: "medication", id, changedKeys: changed },
        meta,
      );

      return withEndedAnswers(tx, toMedication(updated));
    });
  }

  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return deleteRecord({ db: this.db, audit: this.audit }, "medication", id, meta);
  }

  private readAs<T>(meta: ReqMeta, target: string, read: (tx: ReadTx) => Promise<T>): Promise<T> {
    const args = {
      scope: "medications" as const,
      actor: meta.actorUserId,
      target,
      ip: meta.clientIp,
    };
    return auditedRead({ db: this.db, consent: this.consent, audit: this.audit }, args, read);
  }
}

type Existing = {
  name: string;
  status: string;
  startDate: Date | null;
  stopDate: Date | null;
  doseText: string | null;
  doseValue: number | null;
  doseUnit: string | null;
};

/**
 * What no longer fits once `dto` is saved, set to nothing. The rest of a record may not
 * say something else than what was changed: an export would send both.
 */
function outdatedBy(dto: UpdateMedicationDto, existing: Existing) {
  const newStatus = dto.status !== existing.status && dto.status;
  const wasOver = existing.status !== "active" && existing.status !== "paused";
  const outdatedEnd =
    ((newStatus === "active" || (newStatus === "paused" && wasOver)) &&
      endWhenBack(existing.stopDate)) ||
    ((newStatus === "completed" || newStatus === "stopped") &&
      endWhenOver(existing.stopDate, existing.startDate));
  return {
    ...(dto.name !== undefined && dto.name !== existing.name && { ...NO_CODE, genericName: null }),
    ...(outdatedEnd && {
      stopDate: outdatedEnd.date,
      stopDatePrecision: outdatedEnd.precision,
    }),
  };
}
