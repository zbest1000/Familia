import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { POLICY_VERSION } from "@familia/consent-engine";
import { addDays, dueDateFrom, firstCheckInDay, pregnancyDateProblem } from "@familia/domain";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { nextVersion, type ReqMeta } from "../health-records/record-changes";

import type { PregnancyDatesDto, SaveCheckInDto, UpdatePregnancyDto } from "./dto";
import type {
  Pregnancy,
  PregnancyBasis,
  PregnancyCheckIn,
  PregnancyEndReason,
  PregnancyFeeling,
  PregnancyMovement,
  PregnancyPain,
} from "@familia/domain";
import type {
  Pregnancy as PregnancyRow,
  PregnancyCheckIn as CheckInRow,
  Prisma as PrismaTypes,
} from "@prisma/client";

type Tx = PrismaTypes.TransactionClient;
type CheckInIds = { id: string; checkInId: string };

const dayOf = (date: Date): string => date.toISOString().slice(0, 10);
const storedDay = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

function toPregnancy(row: PregnancyRow): Pregnancy {
  const basis = row.basis as PregnancyBasis;
  const basisDate = dayOf(row.basisDate);
  return {
    id: row.id,
    basis,
    basisDate,
    dueDate: dueDateFrom(basis, basisDate),
    showOnHome: row.showOnHome,
    endedAt: row.endedAt?.toISOString() ?? null,
    endReason: row.endReason as PregnancyEndReason | null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const toCheckIn = (row: CheckInRow): PregnancyCheckIn => ({
  id: row.id,
  day: dayOf(row.day),
  feeling: row.feeling as PregnancyFeeling | null,
  pains: row.pains as PregnancyPain[],
  pain: row.pain,
  movement: row.movement as PregnancyMovement | null,
  note: row.note,
  tellDoctor: row.tellDoctor,
  updatedAt: row.updatedAt.toISOString(),
});

const alreadyTracking = () => new ConflictException({ error: "already_tracking" });

function assertPossible({ basis, date }: PregnancyDatesDto): void {
  // It can be another day where the person is.
  const problem = pregnancyDateProblem(basis, date, dayOf(new Date()), 1);
  if (problem) throw new BadRequestException({ error: "impossible_date", problem });
}

/**
 * A pregnancy and its daily check-ins. Only the person can see them, and nothing else in the app
 * reads them. The activity log says "a record", never of which kind: its entries stay when the
 * person deletes everything here.
 */
@Injectable()
export class PregnancyService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  /** The one that is tracked now first, then those that ended, the newest first. */
  async list(meta: ReqMeta): Promise<Pregnancy[]> {
    return this.db.read(meta.actorUserId, async (tx) => {
      await this.writeRead(tx, meta);
      const rows = await tx.pregnancy.findMany({
        where: { userId: meta.actorUserId },
        orderBy: [{ endedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
      });
      return rows.map(toPregnancy);
    });
  }

  /** Only the due date, and only if the person turned it on. */
  async onHome(meta: ReqMeta): Promise<{ dueDate: string } | null> {
    return this.db.read(meta.actorUserId, async (tx) => {
      const row = await tx.pregnancy.findFirst({
        where: { userId: meta.actorUserId, endedAt: null, showOnHome: true },
      });
      if (!row) return null;
      await this.writeRead(tx, meta);
      return { dueDate: toPregnancy(row).dueDate };
    });
  }

  /** One at a time. The very same one again, after a lost answer, changes nothing. */
  async start(dto: PregnancyDatesDto, meta: ReqMeta): Promise<Pregnancy> {
    assertPossible(dto);
    const userId = meta.actorUserId;
    return this.db.run(userId, async (tx) => {
      const id = randomUUID();
      const given = { basis: dto.basis, basisDate: storedDay(dto.date) };
      // If two arrive at once, the second waits here for the first.
      const { count } = await tx.pregnancy.createMany({
        data: { id, userId, ...given },
        skipDuplicates: true,
      });
      if (count === 1) {
        await this.write(tx, "created", id, meta);
        return toPregnancy(await tx.pregnancy.findUniqueOrThrow({ where: { id } }));
      }
      const now = await tx.pregnancy.findFirst({ where: { userId, endedAt: null } });
      if (!now || !isDeepStrictEqual({ ...now, ...given }, now)) throw alreadyTracking();
      return toPregnancy(now);
    });
  }

  async update(id: string, dto: UpdatePregnancyDto, meta: ReqMeta): Promise<Pregnancy> {
    if (dto.dates) assertPossible(dto.dates);
    try {
      return await this.db.run(meta.actorUserId, async (tx) => {
        const before = await this.locked(tx, id, meta);
        const data = {
          ...(dto.dates && { basis: dto.dates.basis, basisDate: storedDay(dto.dates.date) }),
          ...(dto.showOnHome !== undefined && { showOnHome: dto.showOnHome }),
          ...(dto.end && { endedAt: before.endedAt ?? new Date(), endReason: dto.end.reason }),
          ...(dto.end === null && { endedAt: null, endReason: null }),
        };
        const after = { ...before, ...data };
        // Nothing on Home reminds of one that ended.
        if (after.endedAt) after.showOnHome = false;
        if (isDeepStrictEqual(after, before)) return toPregnancy(before);
        await this.write(tx, "updated", id, meta);
        return toPregnancy(
          await tx.pregnancy.update({
            where: { id },
            data: { ...data, showOnHome: after.showOnHome, updatedAt: nextVersion(before) },
          }),
        );
      });
    } catch (err) {
      // Going on with one that ended, while there is another.
      const isTaken = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      throw isTaken ? alreadyTracking() : err;
    }
  }

  /** For good, with all its check-ins. */
  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return this.db.run(meta.actorUserId, async (tx) => {
      const where = { id, userId: meta.actorUserId };
      const { count } = await tx.pregnancy.deleteMany({ where });
      if (count === 0) throw new NotFoundException();
      await this.write(tx, "deleted", id, meta);
      return { ok: true };
    });
  }

  /** The newest first. */
  async listCheckIns(pregnancyId: string, meta: ReqMeta): Promise<PregnancyCheckIn[]> {
    const userId = meta.actorUserId;
    return this.db.read(userId, async (tx) => {
      const own = await tx.pregnancy.findFirst({ where: { id: pregnancyId, userId } });
      if (!own) throw new NotFoundException();
      await this.writeRead(tx, meta);
      const rows = await tx.pregnancyCheckIn.findMany({
        where: { pregnancyId, userId },
        orderBy: { day: "desc" },
      });
      return rows.map(toCheckIn);
    });
  }

  /**
   * One for each day: saving again replaces that day's, unless it was changed since the form was
   * opened. The same answers again, after a lost answer, change nothing.
   */
  async saveCheckIn(
    pregnancyId: string,
    { ifUpdatedAt, day, ...answers }: SaveCheckInDto,
    meta: ReqMeta,
  ): Promise<PregnancyCheckIn> {
    // It can be tomorrow where the person is.
    if (day > addDays(dayOf(new Date()), 1)) {
      throw new BadRequestException({ error: "impossible_date" });
    }
    const userId = meta.actorUserId;
    return this.db.run(userId, async (tx) => {
      const { endedAt, dueDate } = toPregnancy(await this.locked(tx, pregnancyId, meta));
      if (endedAt) throw new ConflictException({ error: "tracking_ended" });
      if (day < firstCheckInDay(dueDate)) {
        throw new BadRequestException({ error: "impossible_date" });
      }
      const before = await tx.pregnancyCheckIn.findFirst({
        where: { pregnancyId, userId, day: storedDay(day) },
      });
      if (!before) {
        const created = await tx.pregnancyCheckIn.create({
          data: { pregnancyId, userId, day: storedDay(day), ...answers },
        });
        await this.write(tx, "created", created.id, meta);
        return toCheckIn(created);
      }
      if (isDeepStrictEqual({ ...before, ...answers }, before)) return toCheckIn(before);
      if (ifUpdatedAt === null || Date.parse(ifUpdatedAt) !== before.updatedAt.getTime()) {
        throw new ConflictException({ error: "changed_since", current: toCheckIn(before) });
      }
      return this.change(tx, before, answers, meta);
    });
  }

  /** Whether the person wants to tell their doctor about it. Also once the tracking ended. */
  async markCheckIn(
    ids: CheckInIds,
    tellDoctor: boolean,
    meta: ReqMeta,
  ): Promise<PregnancyCheckIn> {
    return this.db.run(meta.actorUserId, async (tx) => {
      await this.locked(tx, ids.id, meta);
      const before = await tx.pregnancyCheckIn.findFirst({ where: this.whichCheckIn(ids, meta) });
      if (!before) throw new NotFoundException();
      if (before.tellDoctor === tellDoctor) return toCheckIn(before);
      return this.change(tx, before, { tellDoctor }, meta);
    });
  }

  async removeCheckIn(ids: CheckInIds, meta: ReqMeta): Promise<{ ok: true }> {
    return this.db.run(meta.actorUserId, async (tx) => {
      const where = this.whichCheckIn(ids, meta);
      const { count } = await tx.pregnancyCheckIn.deleteMany({ where });
      if (count === 0) throw new NotFoundException();
      await this.write(tx, "deleted", ids.checkInId, meta);
      return { ok: true };
    });
  }

  private readonly whichCheckIn = ({ id, checkInId }: CheckInIds, meta: ReqMeta) => ({
    id: checkInId,
    pregnancyId: id,
    userId: meta.actorUserId,
  });

  private async change(
    tx: Tx,
    before: CheckInRow,
    data: PrismaTypes.PregnancyCheckInUpdateInput,
    meta: ReqMeta,
  ): Promise<PregnancyCheckIn> {
    await this.write(tx, "updated", before.id, meta);
    return toCheckIn(
      await tx.pregnancyCheckIn.update({
        where: { id: before.id },
        data: { ...data, updatedAt: nextVersion(before) },
      }),
    );
  }

  /** Changes of one pregnancy and its check-ins wait for each other. */
  private async locked(tx: Tx, id: string, meta: ReqMeta): Promise<PregnancyRow> {
    await tx.$queryRaw`SELECT 1 FROM "Pregnancy" WHERE id = ${id} FOR UPDATE`;
    const row = await tx.pregnancy.findFirst({ where: { id, userId: meta.actorUserId } });
    if (!row) throw new NotFoundException();
    return row;
  }

  private writeRead(tx: Parameters<AuditService["writeOwnRead"]>[3], meta: ReqMeta) {
    return this.audit.writeOwnRead(meta.actorUserId, { kind: "personal_log" }, meta.clientIp, tx);
  }

  private async write(
    tx: Tx,
    what: "created" | "updated" | "deleted",
    subjectId: string,
    meta: ReqMeta,
  ): Promise<void> {
    await this.audit.write(
      {
        eventType: `record.${what}`,
        subjectId,
        actorUserId: meta.actorUserId,
        targetUserId: meta.actorUserId,
        fromState: what === "created" ? null : "saved",
        toState: what === "deleted" ? "removed" : "saved",
        metadata: { kind: "personal_log" },
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp: meta.clientIp ?? null,
      },
      tx,
    );
  }
}
