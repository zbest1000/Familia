import { POLICY_VERSION } from "@familia/consent-engine";
import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ZodError } from "zod";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { isVisible } from "../common/visible-text";
import { ConsentService } from "../consent/consent.service";

import { auditedRead } from "./audited-read";
import { NewMedicationDto, UpdateMedicationDto } from "./dto";
import { endWhenBack, endWhenOver, endWhenRemoved, NO_CODE, stripUndef } from "./partial-change";
import { MEDICATION_SELECT, toMedication } from "./record-rows";
import { toStoredDate } from "./stored-date";

import type { Prisma } from "@prisma/client";

type ReqMeta = { actorUserId: string; clientIp?: string | null };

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
      return rows.map(toMedication);
    });
  }

  async getById(id: string, meta: ReqMeta) {
    return this.readAs(meta, meta.actorUserId, async (tx) => {
      const row = await tx.medication.findFirst({
        where: { id, userId: meta.actorUserId },
        select: MEDICATION_SELECT,
      });
      if (!row) throw new NotFoundException();
      return toMedication(row);
    });
  }

  async create(targetUserId: string, dto: NewMedicationDto, meta: ReqMeta) {
    if (meta.actorUserId !== targetUserId) {
      throw new ForbiddenException("you can only add records to your own profile");
    }
    return this.db.run(meta.actorUserId, async (tx) => {
      const profile = await tx.profile.findFirst({
        where: { ownerUserId: targetUserId, kind: "self" },
      });
      if (!profile) throw new NotFoundException("self-profile missing");

      const startDate = toStoredDate(dto.startDate ?? null);
      const stopDate = toStoredDate(dto.stopDate ?? null);
      const created = await tx.medication.create({
        select: MEDICATION_SELECT,
        data: {
          userId: targetUserId,
          profileId: profile.id,
          name: dto.name,
          genericName: dto.genericName ?? null,
          codeSystem: dto.codeSystem ?? null,
          code: dto.code ?? null,
          doseValue: dto.doseValue ?? null,
          doseUnit: dto.doseUnit ?? null,
          doseText: dto.doseText ?? null,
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
          source: "manual",
          sensitivity: "standard",
        },
      });

      await this.audit.write(
        {
          eventType: "record.created",
          subjectId: created.id,
          actorUserId: meta.actorUserId,
          targetUserId,
          // Never the clinical status: the audit trail is permanent.
          fromState: null,
          toState: "saved",
          metadata: { kind: "medication" },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );

      return toMedication(created);
    });
  }

  async update(id: string, dto: UpdateMedicationDto, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      // Another change at the same time waits, so that each knows what the other saved.
      await tx.$queryRaw`SELECT 1 FROM "Medication" WHERE id = ${id} FOR UPDATE`;
      const existing = await tx.medication.findUnique({
        where: { id },
        select: {
          userId: true,
          name: true,
          status: true,
          stopDate: true,
          doseText: true,
          doseValue: true,
          doseUnit: true,
        },
      });
      if (!existing) throw new NotFoundException();
      if (existing.userId !== meta.actorUserId) {
        throw new ForbiddenException("you can only edit your own records");
      }

      const startDate = toStoredDate(dto.startDate);
      const stopDate = toStoredDate(dto.stopDate);
      const updated = await tx.medication.update({
        where: { id },
        select: MEDICATION_SELECT,
        data: {
          ...outdatedBy(dto, existing),
          ...stripUndef({
            name: dto.name,
            genericName: dto.genericName,
            codeSystem: dto.codeSystem,
            code: dto.code,
            ...changedDose(dto, existing),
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
          }),
        },
      });

      await this.audit.write(
        {
          eventType: "record.updated",
          subjectId: id,
          actorUserId: meta.actorUserId,
          targetUserId: existing.userId,
          fromState: "saved",
          toState: "saved",
          metadata: { kind: "medication", changedKeys: Object.keys(dto) },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );

      return toMedication(updated);
    });
  }

  async softDelete(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return this.db.run(meta.actorUserId, async (tx) => {
      const existing = await tx.medication.findUnique({
        where: { id },
        select: { userId: true, status: true, stopDate: true },
      });
      if (!existing) throw new NotFoundException();
      if (existing.userId !== meta.actorUserId) {
        throw new ForbiddenException("you can only delete your own records");
      }
      // No deletedAt column on Medication yet — for now mark status=completed,
      // a future schema addition will introduce a real soft-delete column.
      // A medicine that has already ended keeps how it did.
      if (existing.status !== "completed" && existing.status !== "stopped") {
        const stopDate = endWhenRemoved(existing.stopDate);
        await tx.medication.update({
          where: { id },
          select: { id: true },
          data: {
            status: "completed",
            stopDate: stopDate.date,
            stopDatePrecision: stopDate.precision,
          },
        });
      }
      await this.audit.write(
        {
          eventType: "record.soft_deleted",
          subjectId: id,
          actorUserId: meta.actorUserId,
          targetUserId: existing.userId,
          fromState: "saved",
          toState: "removed",
          metadata: { kind: "medication" },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );
      return { ok: true };
    });
  }

  private readAs<T>(
    meta: ReqMeta,
    target: string,
    read: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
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
    ((newStatus === "completed" || newStatus === "stopped") && endWhenOver(existing.stopDate));
  return {
    ...(dto.name !== undefined && dto.name !== existing.name && { ...NO_CODE, genericName: null }),
    ...(outdatedEnd && {
      stopDate: outdatedEnd.date,
      stopDatePrecision: outdatedEnd.precision,
    }),
  };
}

type Dose = { doseText?: string | null; doseValue?: number | null; doseUnit?: string | null };

/**
 * What to save of the dose. A record never has a text and a coded dose that disagree,
 * and never loses a dose unless another comes: both could reach a doctor. A text and a
 * coded dose that come together are saved as they are.
 */
function changedDose(dto: UpdateMedicationDto, existing: Existing): Dose {
  const { doseText, doseValue, doseUnit } = dto;
  const text = visible(doseText);
  if (text !== null && text !== visible(existing.doseText)) {
    return { doseText, doseValue: doseValue ?? null, doseUnit: doseUnit ?? null };
  }
  const sent = { doseText, doseValue, doseUnit };
  if (text !== null && doseValue !== undefined && visible(doseUnit) !== null) return sent;

  const value = doseValue ?? existing.doseValue;
  const unit = visible(doseUnit ?? existing.doseUnit);
  const isCoded = value !== null && unit !== null;
  if (value !== existing.doseValue || unit !== visible(existing.doseUnit)) {
    if (!isCoded) {
      throw refused(doseValue === undefined ? "doseUnit" : "doseValue", "send a number and a unit");
    }
    return { doseText: null, doseValue: value, doseUnit: unit };
  }
  if (doseText !== undefined && text === null && visible(existing.doseText) !== null && !isCoded) {
    throw refused("doseText", "send another dose");
  }
  return sent;
}

const visible = (text: string | null | undefined) => (text && isVisible(text) ? text.trim() : null);

const refused = (field: keyof Dose, message: string) =>
  new ZodError([{ code: "custom", path: [field], message, input: undefined }]);
