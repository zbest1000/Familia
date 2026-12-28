import { isDeepStrictEqual } from "node:util";

import { POLICY_VERSION } from "@familia/consent-engine";
import {
  type CycleAnswers,
  type CycleCalendar,
  type CycleDay,
  type CycleSettings,
  inCycleOrder,
} from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { nextVersion } from "../health-records/record-changes";

import type { ChangeCycleSettingsDto, SaveCycleDayDto } from "./dto";
import type { CycleDay as Row, Prisma } from "@prisma/client";

export type Meta = { userId: string; clientIp: string | null };

const OFF: CycleSettings = { on: false, showOnHome: false };

/** A day as the API returns it. */
const toDay = (row: Row): CycleDay => ({
  id: row.id,
  date: row.date.toISOString().slice(0, 10),
  ...(answersOf(row) as CycleAnswers),
  updatedAt: row.updatedAt.toISOString(),
});
const answersOf = ({ bleeding, body, mood, pain }: Pick<Row, keyof CycleAnswers>) => ({
  bleeding,
  body,
  mood,
  pain,
});

/**
 * The period calendar. Nobody but the person sees any of it: it is in no doctor packet, no
 * export and nothing for families. The estimates are worked out where they are shown, by
 * `summarizeCycles` in @familia/domain, and never saved.
 */
@Injectable()
export class CycleService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  async get(meta: Meta): Promise<CycleCalendar> {
    const { userId } = meta;
    return this.db.read(userId, async (tx) => {
      const settings = await settingsOf(tx, userId);
      const where = { userId };
      if (!settings.on) {
        return { ...settings, days: [], hasDays: (await tx.cycleDay.count({ where })) > 0 };
      }
      await this.write(tx, "record.read", meta);
      const rows = await tx.cycleDay.findMany({ where, orderBy: { date: "asc" } });
      return { ...settings, days: rows.map(toDay), hasDays: rows.length > 0 };
    });
  }

  async settings(userId: string): Promise<CycleSettings> {
    return this.db.read(userId, (tx) => settingsOf(tx, userId));
  }

  async change(dto: ChangeCycleSettingsDto, meta: Meta): Promise<CycleSettings> {
    const { userId } = meta;
    return this.db.run(userId, async (tx) => {
      await tx.cycleSettings.createMany({ data: { userId }, skipDuplicates: true });
      // Two tabs can change it at once.
      await tx.$queryRaw`SELECT 1 FROM "CycleSettings" WHERE "userId" = ${userId} FOR UPDATE`;
      const before = await settingsOf(tx, userId);
      const on = dto.on ?? before.on;
      if (dto.showOnHome && !on) throw new ConflictException({ error: "cycle_off" });
      // Turned off, it goes from Home too, and does not come back by itself.
      const after = { on, showOnHome: on && (dto.showOnHome ?? before.showOnHome) };
      if (isDeepStrictEqual(before, after)) return before;
      await tx.cycleSettings.update({ where: { userId }, data: after });
      await this.write(tx, "record.updated", meta);
      return after;
    });
  }

  /**
   * Saves what the person says about one day, in place of what was saved for it. Sent again, it
   * changes nothing. If the day was changed since `ifUpdatedAt`, nothing is saved: 409
   * `changed_since` has it as it is now in `current`. 404 if it was deleted since.
   */
  async save({ date, ifUpdatedAt, ...said }: SaveCycleDayDto, meta: Meta): Promise<CycleDay> {
    const { userId } = meta;
    const answers = inCycleOrder(said);
    return this.db.run(userId, async (tx) => {
      if (!(await settingsOf(tx, userId)).on) throw new ConflictException({ error: "cycle_off" });
      const key = { userId, date: new Date(`${date}T00:00:00.000Z`) };
      if (ifUpdatedAt === null) {
        // If the same day arrives twice at once, the second waits here for the first.
        const { count } = await tx.cycleDay.createMany({
          data: { ...key, ...answers },
          skipDuplicates: true,
        });
        if (count === 1) {
          await this.write(tx, "record.updated", meta);
          return toDay(await tx.cycleDay.findUniqueOrThrow({ where: { userId_date: key } }));
        }
      }
      await tx.$queryRaw`
        SELECT 1 FROM "CycleDay" WHERE "userId" = ${userId} AND "date" = ${key.date}::date
        FOR UPDATE`;
      const before = await tx.cycleDay.findUnique({ where: { userId_date: key } });
      if (!before) throw new NotFoundException();
      // Saved before, though the form may not know that.
      if (isDeepStrictEqual(answersOf(before), answers)) return toDay(before);
      if (ifUpdatedAt === null || Date.parse(ifUpdatedAt) !== before.updatedAt.getTime()) {
        throw new ConflictException({ error: "changed_since", current: toDay(before) });
      }
      await this.write(tx, "record.updated", meta);
      const data = { ...answers, updatedAt: nextVersion(before) };
      return toDay(await tx.cycleDay.update({ where: { id: before.id }, data }));
    });
  }

  async remove(id: string, meta: Meta): Promise<{ ok: true }> {
    return this.db.run(meta.userId, async (tx) => {
      const { count } = await tx.cycleDay.deleteMany({ where: { id, userId: meta.userId } });
      if (count === 0) throw new NotFoundException();
      await this.write(tx, "record.updated", meta);
      return { ok: true };
    });
  }

  async removeAll(meta: Meta): Promise<{ ok: true }> {
    return this.db.run(meta.userId, async (tx) => {
      const { count } = await tx.cycleDay.deleteMany({ where: { userId: meta.userId } });
      if (count > 0) await this.write(tx, "record.updated", meta);
      return { ok: true };
    });
  }

  /**
   * The trail is permanent. So it only says that something was read or changed, never that it
   * was this calendar, which day it was, or whether something was added or deleted.
   */
  private async write(
    tx: { auditEntry: Pick<Prisma.TransactionClient["auditEntry"], "createMany"> },
    eventType: "record.read" | "record.updated",
    { userId, clientIp }: Meta,
  ): Promise<void> {
    await this.audit.write(
      {
        eventType,
        subjectId: userId,
        actorUserId: userId,
        targetUserId: userId,
        fromState: null,
        toState: null,
        metadata: {},
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp,
      },
      tx,
    );
  }
}

async function settingsOf(tx: Pick<ReadTx, "cycleSettings">, userId: string) {
  const select = { on: true, showOnHome: true } as const;
  return (await tx.cycleSettings.findUnique({ where: { userId }, select })) ?? OFF;
}
