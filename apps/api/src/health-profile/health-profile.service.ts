import { ImportedHealthAnswers, NONE_STATEMENTS, inUnit } from "@familia/domain";
import { ConflictException, Injectable } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";

import { canBeAfter, isAfter, isFuture, readDate } from "./answer-dates";
import { lockOwnProfile, type Meta, toEntry, writeChange } from "./shared";

import type { ChangeHealthProfileDto } from "./dto";
import type { AnswerKey, HealthAnswers, HealthAnswersInput, NoneStatement } from "@familia/domain";
import type { HealthProfile, Prisma } from "@prisma/client";
import type { z } from "zod";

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
    const { answers = {}, clear = [], seen, dismissPrompt, endedSeen = [] } = dto;
    const { sexAtBirth, ...others } = answers;
    const save = async (tx: Tx) => {
      const profileId = await lockOwnProfile(tx, meta.userId);
      const contradicted = await contradictedBy(tx, profileId, others);
      if (contradicted.length > 0) throw new ConflictException({ error: "has_records" });
      const row = await tx.healthProfile.findUnique({ where: { profileId } });
      const before = (row?.answers ?? {}) as HealthAnswers;

      const kept = Object.entries(before).filter(([key]) => !clear.includes(key as AnswerKey));
      const isCleared = kept.length < Object.keys(before).length;
      const isAnswered = Object.keys(others).length > 0;
      const screens = row?.seenScreens ?? [];
      const told = [...endedSeen, ...clear, ...Object.keys(others)];
      const data = {
        ...((isCleared || isAnswered) && {
          answers: { ...Object.fromEntries(kept), ...withDate(others, new Date().toISOString()) },
        }),
        ...(seen !== undefined &&
          !screens.includes(seen) && { seenScreens: [...screens, seen].sort((a, b) => a - b) }),
        ...(dismissPrompt && !row?.promptDismissedAt && { promptDismissedAt: new Date() }),
        ...endedWithout(row, told),
      };
      await store(tx, profileId, row, data);

      const isSexChanged =
        (sexAtBirth !== undefined || clear.includes("sexAtBirth")) &&
        (await saveSexAtBirth(tx, meta.userId, sexAtBirth));
      if (isCleared || isAnswered || isSexChanged) {
        await writeChange(this.audit, tx, profileId, meta);
      }
      return profileOf(tx, meta.userId);
    };
    // It is on the person's own row in "User", which `run` must not change.
    const isAboutAccount = sexAtBirth !== undefined || clear.includes("sexAtBirth");
    return isAboutAccount
      ? this.db.runWithAccount(meta.userId, save)
      : this.db.run(meta.userId, save);
  }

  /**
   * Saves answers that the person gave elsewhere, with the dates they have there. No route may
   * offer this: a client could then hide a newer answer behind a date. What is not saved is in
   * `skipped`. If it can't be told which is newer, such as on the same day, what is there stays.
   *
   * For the importer, which has already held back what needs a review. The keys in the result
   * say what was asked, so they don't belong in a log.
   */
  async importAnswers(from: ImportedAnswer[], meta: Meta) {
    const given = from.map(({ answers, at }) => ({
      answers: ImportedHealthAnswers.parse(answers),
      date: readDate(at),
    }));
    return this.db.run(meta.userId, async (tx) => {
      const profileId = await lockOwnProfile(tx, meta.userId);
      const row = await tx.healthProfile.findUnique({ where: { profileId } });
      const answers = new Map<string, unknown>(
        Object.entries((row?.answers ?? {}) as HealthAnswers),
      );
      const saved = new Set<string>();
      const skipped: SkippedAnswer[] = [];
      for (const { answers: input, date } of given) {
        const contradicted = await contradictedBy(tx, profileId, input);
        for (const key of Object.keys(input)) {
          const before = readDate((answers.get(key) as { at: string } | undefined)?.at ?? null);
          const reason = !date
            ? "no_date"
            : isFuture(date)
              ? "future"
              : contradicted.includes(key)
                ? "has_records"
                : before && !isAfter(date, before)
                  ? canBeAfter(date, before)
                    ? "unclear"
                    : "older"
                  : null;
          if (reason) skipped.push({ key, reason });
          if (reason || !date) continue;
          answers.set(key, new Map(Object.entries(withDate(input, date.at))).get(key));
          saved.add(key);
        }
      }
      if (saved.size > 0) {
        const data = {
          answers: Object.fromEntries(answers) as Prisma.InputJsonObject,
          ...endedWithout(row, [...saved]),
        };
        await store(tx, profileId, row, data);
        await writeChange(this.audit, tx, profileId, meta);
      }
      return { saved: [...saved], skipped };
    });
  }
}

/** As `fromFhirHealthAnswer` in @familia/fhir returns it. */
export type ImportedAnswer = { answers: z.input<typeof ImportedHealthAnswers>; at: string | null };

/**
 * `older` is also as old. `unclear` is a day that can be the one of the answer that is there,
 * or the next. `has_records` is an answer that a record contradicts.
 */
type SkippedAnswer = {
  key: string;
  reason: "no_date" | "future" | "has_records" | "older" | "unclear";
};

/** Of the answers that a record ended, those that the person has yet to hear about. */
function endedWithout(row: HealthProfile | null, told: string[]) {
  const before = row?.endedAnswers ?? [];
  const endedAnswers = before.filter((key) => !told.includes(key));
  return endedAnswers.length < before.length ? { endedAnswers } : {};
}

async function store(
  tx: Tx,
  profileId: string,
  row: HealthProfile | null,
  data: Omit<Prisma.HealthProfileUncheckedCreateInput, "profileId">,
): Promise<void> {
  if (Object.keys(data).length === 0) return;
  if (row) await tx.healthProfile.update({ where: { profileId }, data });
  else await tx.healthProfile.create({ data: { ...data, profileId } });
}

/** Everything that the person answered. */
export async function profileOf(tx: ReadTx, userId: string) {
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
    endedAnswers: (saved?.endedAnswers ?? []) as NoneStatement[],
  };
}

/**
 * The answers that can't stand beside a record: "I have none", and for records also "I don't
 * know" and "I'd rather not say". About relatives, those two are about the ones not listed.
 */
async function contradictedBy(
  tx: Tx,
  profileId: string,
  given: HealthAnswersInput,
): Promise<string[]> {
  const statements = Object.entries(given)
    .filter(
      ([key, { state }]) =>
        Object.hasOwn(NONE_STATEMENTS, key) &&
        (key !== "familyHistoryNone" || state === "answered"),
    )
    .map(([key]) => key);
  if (statements.length === 0) return [];
  const [found] = await tx.$queryRaw<{ keys: string[] }[]>`
    SELECT app.statements_with_records(${profileId}) AS keys`;
  return statements.filter((key) => found?.keys.includes(key));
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
