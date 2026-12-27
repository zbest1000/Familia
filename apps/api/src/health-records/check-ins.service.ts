import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { POLICY_VERSION } from "@familia/consent-engine";
import { TEXT_LIMITS, Uuid } from "@familia/domain";
import { Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { visibleText } from "../common/visible-text";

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
});

export const NewCheckInDto = Answers.refine(
  ({ physical, mental, energy, pain, symptoms, freeText }) =>
    [physical, mental, energy, pain].some((answer) => answer !== undefined) ||
    symptoms.length > 0 ||
    Boolean(freeText?.trim()),
  "a check-in needs an answer or a note",
);
export type NewCheckInDto = z.infer<typeof NewCheckInDto>;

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
      const id = randomUUID();
      // If the same draft arrives twice at once, the second waits here for the first.
      const { count } = await tx.checkIn.createMany({
        data: {
          id,
          userId,
          profileId: profile.id,
          scoredAt: new Date(),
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
      // This one was on its way for longer than a later try, which has what they want.
      if (draftTry !== null && before.draftTry !== null && draftTry < before.draftTry) {
        return before;
      }
      const where = { id: before.id };
      const latestTry = { draftTry: draftTry ?? before.draftTry };
      if (isDeepStrictEqual({ ...before, ...answers }, before)) {
        return tx.checkIn.update({ where, data: latestTry });
      }
      await this.write(tx, "record.updated", before.id, userId, meta);
      // Never scoredAt: it says when they answered. They corrected that check-in, and did not do
      // another one, so it keeps its day and its place among the others.
      return tx.checkIn.update({ where, data: { ...answers, ...latestTry } });
    });
  }

  private async write(
    tx: Prisma.TransactionClient,
    eventType: "record.created" | "record.updated",
    subjectId: string,
    userId: string,
    meta: { clientIp?: string | null },
    more: { cadence?: string } = {},
  ): Promise<void> {
    await this.audit.write(
      {
        eventType,
        subjectId,
        actorUserId: userId,
        targetUserId: userId,
        fromState: null,
        toState: "saved",
        metadata: { kind: "check_in", ...more },
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp: meta.clientIp ?? null,
      },
      tx,
    );
  }

  async list(userId: string, limit: number, meta: { clientIp?: string | null }) {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "check_in" }, meta.clientIp, tx);
      return tx.checkIn.findMany({
        where: { userId },
        orderBy: { scoredAt: "desc" },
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
