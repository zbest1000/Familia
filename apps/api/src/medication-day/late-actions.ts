import { randomUUID } from "node:crypto";

import { dayOfDose, doseTimeAt, DoseState, type LateDose, type LateUndo } from "@familia/domain";
import { Injectable } from "@nestjs/common";

import { UserDbService } from "../common/user-db.service";
import { lockRecords } from "../health-records/record-changes";

import {
  medicationOf,
  MedicationDayService,
  type Meta,
  WITH_DOSES,
} from "./medication-day.service";
import { MOST_AHEAD_MS, rememberAction } from "./remember-action";

import type { LateMarkDto } from "./dto";
import type { Prisma } from "@prisma/client";

/**
 * Doses that were marked on a watch or with Siri. They can arrive late, twice, or after their
 * undo. So the last one does not win here: what is there stays.
 */
@Injectable()
export class LateActionsService {
  constructor(
    private readonly db: UserDbService,
    private readonly days: MedicationDayService,
  ) {}

  /** Marks each open dose of one time. An action that is known only learns what is there now. */
  async mark(dto: LateMarkDto, meta: Meta): Promise<{ doses: LateDose[] }> {
    const { userId } = meta;
    const { id: actionId, at, medicationIds, state } = dto;
    return this.db.run(userId, async (tx) => {
      const known = await rememberAction(tx, { userId, id: actionId });
      await lockRecords(tx, "medication", medicationIds);
      const rows = await tx.medication.findMany({
        where: { userId, id: { in: medicationIds } },
        select: WITH_DOSES,
      });
      // A day can begin on a device a little before ours, and "gone" is for good.
      const latest = doseTimeAt(new Date(Date.now() + MOST_AHEAD_MS), dto.timeZone);
      const hasBegun = dayOfDose(at) <= dayOfDose(latest);
      const due = new Set(
        rows
          .map(medicationOf)
          .filter((one) => hasBegun && one.dueOn(dayOfDose(at)).includes(at))
          .map(({ row }) => row.id),
      );
      const saved = await tx.doseMark.findMany({
        where: { userId, medicationId: { in: medicationIds }, dueAt: at },
      });
      const marks = new Map(saved.map((mark) => [mark.medicationId, mark]));

      const added: Prisma.DoseMarkCreateManyInput[] = [];
      const doses = medicationIds.map((medicationId): LateDose => {
        const mark = marks.get(medicationId);
        if (mark) {
          const there = DoseState.parse(mark.state);
          const others = there === state ? "same" : "other";
          return {
            medicationId,
            went: mark.actionId === actionId ? "created" : others,
            state: there,
          };
        }
        if (known?.undoneAt) return { medicationId, went: "removed", state: null };
        if (!due.has(medicationId)) return { medicationId, went: "gone", state: null };
        if (known) return { medicationId, went: "removed", state: null };
        const markedAt = new Date();
        added.push({
          ...{ id: randomUUID(), userId, medicationId, actionId },
          ...{ at, dueAt: at, state, markedAt },
        });
        return { medicationId, went: "created", state };
      });
      await tx.doseMark.createMany({ data: added });
      for (const { id } of added) {
        await this.days.wasChanged(tx, "created", "dose_mark", id ?? "", meta);
      }
      return { doses };
    });
  }

  /** Takes back what that action saved, if nobody has changed it since. */
  async undo(id: string, meta: Meta): Promise<LateUndo> {
    const { userId } = meta;
    return this.db.run(userId, async (tx) => {
      const known = await rememberAction(tx, { userId, id, isUndo: true });
      if (known?.undoneAt) {
        // Only an undo that came first has the same time in both.
        return { removed: known.undoneAt > known.receivedAt, changed: false };
      }
      const where = { userId, actionId: id };
      const about = await tx.doseMark.findMany({ where, select: { medicationId: true } });
      // As for each change of a mark, so that one at the same moment is saved before or after. A
      // removal takes no such lock, so only what is really deleted here counts.
      const medicationIds = about.map(({ medicationId }) => medicationId);
      await lockRecords(tx, "medication", medicationIds);
      const marks = await tx.$queryRaw<{ id: string }[]>`
        DELETE FROM "DoseMark" WHERE "userId" = ${userId} AND "actionId" = ${id}::uuid
        RETURNING id`;
      for (const mark of marks) {
        await this.days.wasChanged(tx, "deleted", "dose_mark", mark.id, meta);
      }
      const removed = marks.length > 0;
      if (known && removed) {
        const undoneAt = new Date(Math.max(Date.now(), known.receivedAt.getTime() + 1));
        await tx.lateAction.update({ where: { userId_id: { userId, id } }, data: { undoneAt } });
      }
      return { removed, changed: known !== null && !removed };
    });
  }
}
