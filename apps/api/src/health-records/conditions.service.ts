import { POLICY_VERSION } from "@familia/consent-engine";
import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { ConsentService } from "../consent/consent.service";

import { auditedRead } from "./audited-read";
import { NewConditionDto, UpdateConditionDto } from "./dto";
import { endWhenBack, endWhenOver, endWhenRemoved, NO_CODE, stripUndef } from "./partial-change";
import { CONDITION_SELECT, toCondition } from "./record-rows";
import { toStoredDate } from "./stored-date";

import type { Prisma } from "@prisma/client";

type ReqMeta = { actorUserId: string; clientIp?: string | null };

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
      return rows.map(toCondition);
    });
  }

  async getById(id: string, meta: ReqMeta) {
    return this.readAs(meta, meta.actorUserId, async (tx) => {
      const row = await tx.condition.findFirst({
        where: { id, userId: meta.actorUserId },
        select: CONDITION_SELECT,
      });
      if (!row) throw new NotFoundException();
      return toCondition(row);
    });
  }

  async create(targetUserId: string, dto: NewConditionDto, meta: ReqMeta) {
    if (meta.actorUserId !== targetUserId) {
      throw new ForbiddenException("you can only add records to your own profile");
    }
    return this.db.run(meta.actorUserId, async (tx) => {
      const profile = await tx.profile.findFirst({
        where: { ownerUserId: targetUserId, kind: "self" },
      });
      if (!profile) throw new NotFoundException("self-profile missing");

      const onset = toStoredDate(dto.onset ?? null);
      const resolved = toStoredDate(dto.resolved ?? null);
      const created = await tx.condition.create({
        select: CONDITION_SELECT,
        data: {
          userId: targetUserId,
          profileId: profile.id,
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
          metadata: { kind: "condition" },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );

      return toCondition(created);
    });
  }

  async update(id: string, dto: UpdateConditionDto, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      const existing = await tx.condition.findUnique({
        where: { id },
        select: { userId: true, name: true, status: true, resolvedDate: true },
      });
      if (!existing) throw new NotFoundException();
      if (existing.userId !== meta.actorUserId) {
        throw new ForbiddenException("you can only edit your own records");
      }
      const onset = toStoredDate(dto.onset);
      const resolved = toStoredDate(dto.resolved);
      const newStatus = dto.status !== existing.status && dto.status;
      const outdatedEnd =
        (newStatus === "active" && endWhenBack(existing.resolvedDate)) ||
        (newStatus === "resolved" && endWhenOver(existing.resolvedDate));
      const updated = await tx.condition.update({
        where: { id },
        select: CONDITION_SELECT,
        data: {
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
          metadata: { kind: "condition", changedKeys: Object.keys(dto).map(toAuditKey) },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );
      return toCondition(updated);
    });
  }

  async softDelete(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return this.db.run(meta.actorUserId, async (tx) => {
      const existing = await tx.condition.findUnique({
        where: { id },
        select: { userId: true, status: true, resolvedDate: true },
      });
      if (!existing) throw new NotFoundException();
      if (existing.userId !== meta.actorUserId) {
        throw new ForbiddenException("you can only delete your own records");
      }
      if (existing.status !== "resolved") {
        const resolved = endWhenRemoved(existing.resolvedDate);
        await tx.condition.update({
          where: { id },
          select: { id: true },
          data: {
            status: "resolved",
            resolvedDate: resolved.date,
            resolvedDatePrecision: resolved.precision,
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
          metadata: { kind: "condition" },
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
