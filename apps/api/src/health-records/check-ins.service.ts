import { POLICY_VERSION } from "@familia/consent-engine";
import { TEXT_LIMITS } from "@familia/domain";
import { Injectable, NotFoundException } from "@nestjs/common";
import { z } from "zod";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { visibleText } from "../common/visible-text";

const Answers = z.object({
  cadence: z.enum(["daily", "weekly", "monthly"]).optional(),
  physical: z.int().min(1).max(10).optional(),
  mental: z.int().min(1).max(10).optional(),
  energy: z.int().min(1).max(10).optional(),
  pain: z.int().min(0).max(10).optional(),
  symptoms: z.array(visibleText(60)).max(40).default([]),
  freeText: z.string().max(TEXT_LIMITS.checkInNote).optional(),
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

      const created = await tx.checkIn.create({
        data: {
          userId,
          profileId: profile.id,
          cadence: dto.cadence ?? null,
          scoredAt: new Date(),
          physical: dto.physical ?? null,
          mental: dto.mental ?? null,
          energy: dto.energy ?? null,
          pain: dto.pain ?? null,
          symptoms: dto.symptoms,
          freeText: dto.freeText ?? null,
        },
      });

      await this.audit.write(
        {
          eventType: "record.created",
          subjectId: created.id,
          actorUserId: userId,
          targetUserId: userId,
          fromState: null,
          toState: "saved",
          metadata: { kind: "check_in", ...(dto.cadence ? { cadence: dto.cadence } : {}) },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );

      return created;
    });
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
