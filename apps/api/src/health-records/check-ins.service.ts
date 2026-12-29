import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { POLICY_VERSION } from "@familia/consent-engine";
import { Iso8601, TEXT_LIMITS, Uuid } from "@familia/domain";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { visibleText } from "../common/visible-text";
import { rememberAction } from "../medication-day/remember-action";

import { stripUndef } from "./partial-change";
import { changedFields, deleteRecord, lockRecord, nextVersion } from "./record-changes";

import type { Prisma } from "@prisma/client";

const Answers = z.object({
  cadence: z.enum(["daily", "weekly", "monthly"]).optional(),
  physical: z.int().min(1).max(10).optional(),
  mental: z.int().min(1).max(10).optional(),
  energy: z.int().min(1).max(10).optional(),
  pain: z.int().min(0).max(10).optional(),
  symptoms: z.array(visibleText(60)).max(40).default([]),
  freeText: z.string().max(TEXT_LIMITS.checkInNote).optional(),
  /** Without it, sending the same check-in again saves another one. */
  draftId: Uuid.optional(),
  /** Which try to save this draft it is, from 1. An earlier one never undoes a later one. */
  draftTry: z.int32().min(1).optional(),
  /**
   * When they answered, for one from a watch, which can arrive much later. Only with a `draftId`,
   * which is then remembered also after the check-in is deleted.
   */
  answeredAt: Iso8601.optional(),
});

const MOST_DAYS_LATE = 8;
/** How far the clock of a device may be ahead of ours. */
const MOST_MINUTES_AHEAD = 5;
const isNearNow = (moment: string): boolean => {
  const late = Date.now() - Date.parse(moment);
  return late <= MOST_DAYS_LATE * 86_400_000 && late >= -MOST_MINUTES_AHEAD * 60_000;
};

type Said = {
  physical?: number | null | undefined;
  mental?: number | null | undefined;
  energy?: number | null | undefined;
  pain?: number | null | undefined;
  symptoms: string[];
  freeText?: string | null | undefined;
};
/** 0 is an answer: no pain. */
const saysSomething = ({ physical, mental, energy, pain, symptoms, freeText }: Said) =>
  [physical, mental, energy, pain].some((answer) => answer !== undefined && answer !== null) ||
  symptoms.length > 0 ||
  Boolean(freeText?.trim());

const NOTHING_SAID = "a check-in needs an answer or a note";
export const NewCheckInDto = Answers.refine(saysSomething, NOTHING_SAID)
  .refine((sent) => !sent.answeredAt || sent.draftId, "answeredAt needs a draftId")
  .refine((sent) => !sent.answeredAt || isNearNow(sent.answeredAt), "answeredAt is too far away");
export type NewCheckInDto = z.infer<typeof NewCheckInDto>;

const { physical, mental, energy, pain, symptoms, freeText } = Answers.shape;
/** Null empties an answer, and a missing one stays. The time stays too: it says when they answered. */
export const UpdateCheckInDto = z.object({
  physical: physical.nullable(),
  mental: mental.nullable(),
  energy: energy.nullable(),
  pain: pain.nullable(),
  symptoms: symptoms.unwrap().optional(),
  freeText: freeText.nullable(),
  /** The `updatedAt` of the check-in that the person looked at. */
  ifUpdatedAt: Iso8601.optional(),
});
export type UpdateCheckInDto = z.infer<typeof UpdateCheckInDto>;

/** Which part of the journal to list. Both moments count as inside. */
export type Period = { from?: string | undefined; until?: string | undefined };

@Injectable()
export class CheckInsService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  async create(userId: string, dto: NewCheckInDto, meta: { clientIp?: string | null }) {
    return this.db.run(userId, async (tx) => {
      const profile = await tx.profile.findFirst({
        where: { ownerUserId: userId, kind: "self" },
      });
      if (!profile) throw new NotFoundException("self-profile missing");

      const answers = {
        cadence: dto.cadence ?? null,
        physical: dto.physical ?? null,
        mental: dto.mental ?? null,
        energy: dto.energy ?? null,
        pain: dto.pain ?? null,
        symptoms: dto.symptoms,
        freeText: dto.freeText ?? null,
      };
      const draftTry = dto.draftTry ?? null;
      const now = new Date();
      const { answeredAt, draftId } = dto;
      const known =
        answeredAt && draftId ? await rememberAction(tx, { userId, id: draftId }) : null;
      if (known) {
        // It must not come back after they deleted it.
        const [saved] = await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM "CheckIn"
          WHERE "userId" = ${userId} AND "draftId" = ${draftId}::uuid FOR UPDATE`;
        if (!saved) throw new ConflictException({ error: "was_removed" });
      }
      const id = randomUUID();
      // If the same draft arrives twice at once, the second waits here for the first.
      const { count } = await tx.checkIn.createMany({
        data: {
          id,
          userId,
          profileId: profile.id,
          scoredAt: answeredAt ? new Date(Math.min(Date.parse(answeredAt), now.getTime())) : now,
          draftId: dto.draftId ?? null,
          draftTry,
          ...answers,
        },
        skipDuplicates: true,
      });
      if (count === 1) {
        const { cadence } = dto;
        await this.write(tx, "record.created", id, userId, meta, cadence ? { cadence } : {});
        return tx.checkIn.findUniqueOrThrow({ where: { id } });
      }

      // Saved before, though the form may not know that. It has what they want saved.
      // Another try at the same moment waits here, so that each knows which one is saved.
      await tx.$queryRaw`
        SELECT 1 FROM "CheckIn"
        WHERE "userId" = ${userId} AND "draftId" = ${dto.draftId}::uuid FOR UPDATE`;
      const before = await tx.checkIn.findFirstOrThrow({
        where: { userId, draftId: dto.draftId ?? null },
      });
      const isSame = isDeepStrictEqual({ ...before, ...answers }, before);
      // They corrected it on its own page, which this form may not know. Only they can say which
      // one they want to keep.
      if (before.corrected && !isSame) {
        throw new ConflictException({ error: "already_saved", id: before.id, current: before });
      }
      // This one was on its way for longer than a later try, which has what they want.
      if (draftTry !== null && before.draftTry !== null && draftTry < before.draftTry) {
        return before;
      }
      const where = { id: before.id };
      const latestTry = { draftTry: draftTry ?? before.draftTry };
      if (isSame) {
        // Nothing that they said is new, so it is the same version.
        return tx.checkIn.update({ where, data: { ...latestTry, updatedAt: before.updatedAt } });
      }
      await this.write(tx, "record.updated", before.id, userId, meta);
      // Never scoredAt: it says when they answered. They corrected that check-in, and did not do
      // another one, so it keeps its day and its place among the others.
      return tx.checkIn.update({
        where,
        data: { ...answers, ...latestTry, updatedAt: nextVersion(before) },
      });
    });
  }

  async getById(userId: string, id: string, meta: { clientIp?: string | null }) {
    return this.db.read(userId, async (tx) => {
      const row = await tx.checkIn.findFirst({ where: { id, userId } });
      if (!row) throw new NotFoundException();
      await this.audit.writeOwnRead(userId, { kind: "check_in" }, meta.clientIp, tx);
      return row;
    });
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateCheckInDto,
    meta: { clientIp?: string | null },
  ) {
    return this.db.run(userId, async (tx) => {
      await lockRecord(tx, "check_in", id);
      const before = await tx.checkIn.findFirst({ where: { id, userId } });
      if (!before) throw new NotFoundException();
      const { ifUpdatedAt, ...said } = dto;
      if (ifUpdatedAt !== undefined && Date.parse(ifUpdatedAt) !== before.updatedAt.getTime()) {
        throw new ConflictException({ error: "changed_since", current: before });
      }

      const data = stripUndef(said);
      const after = { ...before, ...data };
      // They can delete it. An empty one would look as if they had answered that day.
      if (!saysSomething(after)) {
        throw new BadRequestException({ error: "nothing_said", message: NOTHING_SAID });
      }
      const changedKeys = changedFields(before, after);
      if (changedKeys.length === 0) return before;
      await this.write(tx, "record.updated", id, userId, meta, { changedKeys });
      return tx.checkIn.update({
        where: { id },
        // The form that made it may still send its answers, and must not undo this.
        data: { ...data, corrected: true, updatedAt: nextVersion(before) },
      });
    });
  }

  /** For good. */
  async remove(userId: string, id: string, meta: { clientIp?: string | null }) {
    const services = { db: this.db, audit: this.audit };
    return deleteRecord(services, "check_in", id, { actorUserId: userId, ...meta });
  }

  private async write(
    tx: Prisma.TransactionClient,
    eventType: "record.created" | "record.updated",
    subjectId: string,
    userId: string,
    meta: { clientIp?: string | null },
    more: { cadence?: string; changedKeys?: string[] } = {},
  ): Promise<void> {
    await this.audit.write(
      {
        eventType,
        subjectId,
        actorUserId: userId,
        targetUserId: userId,
        fromState: eventType === "record.created" ? null : "saved",
        toState: "saved",
        metadata: { kind: "check_in", ...more },
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp: meta.clientIp ?? null,
      },
      tx,
    );
  }

  /** The newest ones first. */
  async list(
    userId: string,
    { limit, from, until }: Period & { limit: number },
    meta: { clientIp?: string | null },
  ) {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "check_in" }, meta.clientIp, tx);
      return tx.checkIn.findMany({
        where: {
          userId,
          scoredAt: {
            ...(from && { gte: new Date(from) }),
            ...(until && { lte: new Date(until) }),
          },
        },
        orderBy: [{ scoredAt: "desc" }, { id: "desc" }],
        take: limit,
      });
    });
  }

  async latest(userId: string, meta: { clientIp?: string | null }) {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "check_in" }, meta.clientIp, tx);
      return tx.checkIn.findFirst({
        where: { userId },
        orderBy: { scoredAt: "desc" },
      });
    });
  }
}
