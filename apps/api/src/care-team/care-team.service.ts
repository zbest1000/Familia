import { byCareTeamOrder, MOST_CARE_TEAM } from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { stripUndef } from "../health-records/partial-change";
import {
  assertSameVersion,
  changedFields,
  deleteRecord,
  lockRecord,
  nextVersion,
  type ReqMeta,
  saveNew,
  writeRecordEntry,
} from "../health-records/record-changes";

import type { NewCareTeamMemberDto, UpdateCareTeamMemberDto } from "./dto";
import type { CareTeamMember, RecordSource } from "@familia/domain";
import type { Prisma } from "@prisma/client";

const SELECT = {
  id: true,
  profileId: true,
  name: true,
  role: true,
  practice: true,
  phone: true,
  address: true,
  portalUrl: true,
  notes: true,
  isPrimary: true,
  source: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.CareTeamMemberSelect;

type Row = Prisma.CareTeamMemberGetPayload<{ select: typeof SELECT }>;

const toMember = (row: Row): CareTeamMember => ({
  ...row,
  source: row.source as RecordSource,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/**
 * The people and places that care for a person. Nobody else can see them.
 *
 * Adding and changing use `runWithAccount`, so that two at once wait for each other: only one
 * can be the primary one.
 */
@Injectable()
export class CareTeamService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  async list({ actorUserId: userId, clientIp }: ReqMeta): Promise<CareTeamMember[]> {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "care_team" }, clientIp, tx);
      const rows = await tx.careTeamMember.findMany({
        where: { userId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: SELECT,
      });
      return rows.map(toMember).sort(byCareTeamOrder);
    });
  }

  async getById(id: string, { actorUserId: userId, clientIp }: ReqMeta): Promise<CareTeamMember> {
    return this.db.read(userId, async (tx) => {
      const row = await tx.careTeamMember.findFirst({ where: { id, userId }, select: SELECT });
      if (!row) throw new NotFoundException();
      const what = { kind: "care_team", subjectId: id } as const;
      await this.audit.writeOwnRead(userId, what, clientIp, tx);
      return toMember(row);
    });
  }

  async create(dto: NewCareTeamMemberDto, meta: ReqMeta): Promise<CareTeamMember> {
    const { draftId } = dto;
    const userId = meta.actorUserId;
    return this.db.runWithAccount(userId, async (tx) => {
      const isThere =
        draftId !== undefined &&
        (await tx.careTeamMember.count({ where: { userId, draftId } })) > 0;
      if (!isThere && (await tx.careTeamMember.count({ where: { userId } })) >= MOST_CARE_TEAM) {
        throw new ConflictException({ error: "too_many_entries" });
      }
      const fields = {
        name: dto.name,
        role: dto.role ?? null,
        practice: dto.practice ?? null,
        phone: dto.phone ?? null,
        address: dto.address ?? null,
        portalUrl: dto.portalUrl ?? null,
        notes: dto.notes ?? null,
        isPrimary: dto.isPrimary ?? false,
      };
      // First, or the new one would be refused. Not for a repeat, which changes nothing.
      if (fields.isPrimary && !isThere) await this.endPrimary(tx, meta);
      const saved = await saveNew(
        this.audit,
        tx,
        {
          ...{ kind: "care_team_member", draftId, fields },
          add: (row) =>
            tx.careTeamMember.createMany({ data: { ...row, ...fields }, skipDuplicates: true }),
          find: (where) => tx.careTeamMember.findFirst({ where, select: SELECT }),
        },
        meta,
      );
      return toMember(saved);
    });
  }

  async update(id: string, dto: UpdateCareTeamMemberDto, meta: ReqMeta): Promise<CareTeamMember> {
    const userId = meta.actorUserId;
    return this.db.runWithAccount(userId, async (tx) => {
      // Removing it doesn't lock the account.
      await lockRecord(tx, "care_team_member", id);
      const existing = await tx.careTeamMember.findFirst({ where: { id, userId }, select: SELECT });
      if (!existing) throw new NotFoundException();
      const before = toMember(existing);
      assertSameVersion(dto.ifUpdatedAt, { ...existing, originalValues: null }, before);
      const { ifUpdatedAt: _, ...said } = dto;
      const data = stripUndef(said);
      const changedKeys = changedFields(before, { ...before, ...data });
      if (data.isPrimary && !existing.isPrimary) await this.endPrimary(tx, meta);
      const updated = await tx.careTeamMember.update({
        where: { id },
        select: SELECT,
        data: { ...data, updatedAt: nextVersion(existing) },
      });
      const record = { kind: "care_team_member", id, changedKeys } as const;
      await writeRecordEntry(this.audit, tx, "updated", record, meta);
      return toMember(updated);
    });
  }

  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return deleteRecord({ db: this.db, audit: this.audit }, "care_team_member", id, meta);
  }

  /** Another one takes its place. That changes this one too, so the activity log has it. */
  private async endPrimary(tx: Prisma.TransactionClient, meta: ReqMeta): Promise<void> {
    const row = await tx.careTeamMember.findFirst({
      where: { userId: meta.actorUserId, isPrimary: true },
      select: { id: true, updatedAt: true },
    });
    if (!row) return;
    const { count } = await tx.careTeamMember.updateMany({
      where: { id: row.id },
      data: { isPrimary: false, updatedAt: nextVersion(row) },
    });
    if (count === 0) return; // Removed at this moment.
    const changedKeys = ["isPrimary"];
    const record = { kind: "care_team_member", id: row.id, changedKeys } as const;
    await writeRecordEntry(this.audit, tx, "updated", record, meta);
  }
}
