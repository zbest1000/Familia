import { NONE_STATEMENTS, inUnit } from "@familia/domain";
import { ConflictException, Injectable } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";

import { lockOwnProfile, type Meta, toEntry, writeEntry } from "./shared";

import type { ChangeHealthProfileDto } from "./dto";
import type { AnswerKey, HealthAnswers, HealthAnswersInput } from "@familia/domain";
import type { HealthProfile, Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;
type SexAnswer = NonNullable<HealthAnswersInput["sexAtBirth"]>;

@Injectable()
export class HealthProfileService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  async get({ userId, clientIp }: Meta) {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "health_profile" }, clientIp, tx);
      return profileOf(tx, userId);
    });
  }

  /** Saves only what `dto` names, all of it or nothing. */
  async change(dto: ChangeHealthProfileDto, meta: Meta) {
    const { answers = {}, clear = [], seen, dismissPrompt } = dto;
    const { sexAtBirth, ...others } = answers;
    const save = async (tx: Tx) => {
      const profileId = await lockOwnProfile(tx, meta.userId);
      await refuseContradictions(tx, profileId, others);
      const row = await tx.healthProfile.findUnique({ where: { profileId } });
      const before = (row?.answers ?? {}) as HealthAnswers;

      const kept = Object.entries(before).filter(([key]) => !clear.includes(key as AnswerKey));
      const isCleared = kept.length < Object.keys(before).length;
      const isAnswered = Object.keys(others).length > 0;
      const screens = row?.seenScreens ?? [];
      const data = {
        ...((isCleared || isAnswered) && {
          answers: { ...Object.fromEntries(kept), ...withDate(others, new Date().toISOString()) },
        }),
        ...(seen !== undefined &&
          !screens.includes(seen) && { seenScreens: [...screens, seen].sort((a, b) => a - b) }),
        ...(dismissPrompt && !row?.promptDismissedAt && { promptDismissedAt: new Date() }),
      };
      if (Object.keys(data).length > 0) {
        if (row) await tx.healthProfile.update({ where: { profileId }, data });
        else await tx.healthProfile.create({ data: { ...data, profileId } });
      }

      const isSexChanged =
        (sexAtBirth !== undefined || clear.includes("sexAtBirth")) &&
        (await saveSexAtBirth(tx, meta.userId, sexAtBirth));
      if (isCleared || isAnswered || isSexChanged) {
        const about = { kind: "health_profile", id: profileId } as const;
        await writeEntry(this.audit, tx, "updated", about, meta);
      }
      return profileOf(tx, meta.userId);
    };
    // It is on the person's own row in "User", which `run` must not change.
    const isAboutAccount = sexAtBirth !== undefined || clear.includes("sexAtBirth");
    return isAboutAccount
      ? this.db.runWithAccount(meta.userId, save)
      : this.db.run(meta.userId, save);
  }
}

/** Everything that the person answered. */
async function profileOf(tx: ReadTx, userId: string) {
  const { sexAtBirth, ownedProfiles } = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      sexAtBirth: true,
      ownedProfiles: {
        where: { kind: "self" },
        select: {
          id: true,
          healthProfile: true,
          familyHistory: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
        },
      },
    },
  });
  const [profile] = ownedProfiles;
  const saved: HealthProfile | null = profile?.healthProfile ?? null;
  return {
    profileId: profile?.id ?? null,
    answers: {
      ...(sexAtBirth !== null && { sexAtBirth: toSexAnswer(sexAtBirth) }),
      ...((saved?.answers ?? {}) as HealthAnswers),
    },
    familyHistory: (profile?.familyHistory ?? []).map(toEntry),
    seenScreens: saved?.seenScreens ?? [],
    promptDismissedAt: saved?.promptDismissedAt ?? null,
  };
}

/** "I have none", or no answer to that question, beside a record of one. */
async function refuseContradictions(
  tx: Tx,
  profileId: string,
  answers: HealthAnswersInput,
): Promise<void> {
  const statements = Object.keys(answers).filter((key) => Object.hasOwn(NONE_STATEMENTS, key));
  if (statements.length === 0) return;
  const [found] = await tx.$queryRaw<{ keys: string[] }[]>`
    SELECT app.statements_with_records(${profileId}) AS keys`;
  if (statements.some((key) => found?.keys.includes(key))) {
    throw new ConflictException({ error: "has_records" });
  }
}

function withDate(answers: Omit<HealthAnswersInput, "sexAtBirth">, at: string): HealthAnswers {
  const { heightCm, weightKg, ...others } = answers;
  const height = heightCm?.state === "answered" && { value: inUnit(heightCm.typed, "cm") };
  const weight = weightKg?.state === "answered" && { value: inUnit(weightKg.typed, "kg") };
  return {
    ...Object.fromEntries(Object.entries(others).map(([key, answer]) => [key, { ...answer, at }])),
    ...(heightCm && { heightCm: { ...heightCm, ...height, at } }),
    ...(weightKg && { weightKg: { ...weightKg, ...weight, at } }),
  } as HealthAnswers;
}

const toSexAnswer = (saved: string) => {
  if (saved === "unknown") return { state: "unknown" } as const;
  if (saved === "prefer_not_to_say") return { state: "declined" } as const;
  return { state: "answered", value: saved } as SexAnswer;
};

/** The account's word for the answer. Returns whether it is another one than before. */
async function saveSexAtBirth(tx: Tx, userId: string, answer?: SexAnswer): Promise<boolean> {
  const words = { unknown: "unknown", declined: "prefer_not_to_say" } as const;
  const sexAtBirth = !answer
    ? null
    : answer.state === "answered"
      ? answer.value
      : words[answer.state];
  const before = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { sexAtBirth: true },
  });
  if (before.sexAtBirth === sexAtBirth) return false;
  await tx.user.update({ where: { id: userId }, data: { sexAtBirth }, select: { id: true } });
  return true;
}
