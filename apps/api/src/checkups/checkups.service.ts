import { lastDayOf, type Rule, rulesFor, type Saved, schedule } from "@familia/checkups";
import { POLICY_VERSION } from "@familia/consent-engine";
import {
  addDays,
  CheckupRuleId,
  type CheckupChanges,
  type Checkups,
  type CheckupTest,
  type FamilyCondition,
  type HealthAnswers,
  MOST_CHECKUP_DATES,
  MOST_OWN_CHECKUPS,
  type SexualHealthChanges,
  testersOnly,
} from "@familia/domain";
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { todayIn } from "../account/rules";
import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { profileOf } from "../health-profile/health-profile.service";
import { lockOwnProfile, type Meta } from "../health-profile/shared";

import type { NewCheckupDateDto, NewCheckupDto } from "./dto";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

const dayOf = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;
const toDate = (day: string | null) => (day === null ? null : new Date(`${day}T00:00:00.000Z`));

/** It is tomorrow already in places 14 hours ahead, and yesterday in those 12 behind. */
const dayAway = (hours: number) =>
  new Date(Date.now() + hours * 3_600_000).toISOString().slice(0, 10);

const PRECISIONS = { 4: "year", 7: "month", 10: "day" } as const;

/** Only the person sees any of this, and the audit trail never says which checkup it was. */
@Injectable()
export class CheckupsService {
  readonly #isTestVersion: boolean;

  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.#isTestVersion = testersOnly(config.get<string>("TESTERS_ONLY"));
  }

  async list({ userId, clientIp }: Meta): Promise<Checkups> {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "checkups" }, clientIp, tx);
      return this.#listOf(tx, userId);
    });
  }

  async add({ name, intervalMonths, nextOn, draftId }: NewCheckupDto, meta: Meta) {
    requireToCome(nextOn);
    return this.#change(meta, async (tx) => {
      const { userId } = meta;
      const saved = await tx.checkup.findFirst({ where: { userId, draftId } });
      if (saved) {
        const isSame =
          saved.name === name &&
          saved.intervalMonths === intervalMonths &&
          dayOf(saved.nextOn) === nextOn;
        if (!isSame) throw new ConflictException({ error: "already_saved" });
        return false;
      }
      if ((await tx.checkup.count({ where: { userId, rule: null } })) >= MOST_OWN_CHECKUPS) {
        throw new ConflictException({ error: "too_many" });
      }
      const next = await nextDate(tx, userId, nextOn);
      await tx.checkup.create({ data: { userId, name, intervalMonths, ...next, draftId } });
      return true;
    });
  }

  async change({ checkup, nextOn, ...dto }: CheckupChanges, meta: Meta) {
    requireToCome(nextOn);
    return this.#change(meta, async (tx) => {
      const id = await this.#idOf(tx, meta.userId, checkup);
      const next = nextOn === undefined ? {} : await nextDate(tx, meta.userId, nextOn);
      await tx.checkup.update({ where: { id }, data: { ...dto, ...next } });
      return true;
    });
  }

  async done({ checkup, on, test, nextOn, draftId }: NewCheckupDateDto, meta: Meta) {
    if (on.value > dayAway(14).slice(0, on.value.length)) {
      throw new UnprocessableEntityException({ error: "future" });
    }
    requireToCome(nextOn);
    return this.#change(meta, async (tx) => {
      const { userId } = meta;
      const saved = await tx.checkupDone.findFirst({
        where: { userId, draftId },
        include: { checkup: true },
      });
      if (saved) {
        const isSame =
          [saved.checkup.id, saved.checkup.rule].includes(checkup) &&
          saved.doneOn === on.value &&
          saved.test === test &&
          // It is a part of the form too, and must not get lost without a word.
          (nextOn === undefined || dayOf(saved.checkup.nextOn) === nextOn);
        if (!isSame) throw new ConflictException({ error: "already_saved" });
        return false;
      }
      const { dateOfBirth } = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (dateOfBirth && on.value < (dayOf(dateOfBirth) ?? "").slice(0, on.value.length)) {
        throw new UnprocessableEntityException({ error: "before_birth" });
      }
      if ((await tx.checkupDone.count({ where: { userId } })) >= MOST_CHECKUP_DATES) {
        throw new ConflictException({ error: "too_many" });
      }
      const checkupId = await this.#idOf(tx, userId, checkup, test);
      await tx.checkupDone.create({
        data: { userId, checkupId, doneOn: on.value, test, draftId },
      });
      if (nextOn !== undefined) {
        const data = await nextDate(tx, userId, nextOn, lastDayOf(on.value));
        await tx.checkup.update({ where: { id: checkupId }, data });
      }
      return true;
    });
  }

  async removeDone(id: string, meta: Meta) {
    return this.#change(meta, async (tx) => {
      const { count } = await tx.checkupDone.deleteMany({ where: { id, userId: meta.userId } });
      if (count === 0) throw new NotFoundException();
      return true;
    });
  }

  async remove(id: string, meta: Meta) {
    return this.#change(meta, async (tx) => {
      const where = { id, userId: meta.userId, rule: null };
      const { count } = await tx.checkup.deleteMany({ where });
      if (count === 0) throw new NotFoundException();
      return true;
    });
  }

  /** Turned off, what they said is kept, but not shown. The page tells them. */
  async choose({ isOn, ...answers }: SexualHealthChanges, meta: Meta) {
    return this.#change(meta, async (tx) => {
      const { userId } = meta;
      const data = { ...answers, ...(isOn !== undefined && { sexualHealth: isOn }) };
      await tx.checkupChoices.upsert({
        where: { userId },
        update: data,
        create: { ...data, userId },
      });
      return true;
    });
  }

  /**
   * One change after the other. `fn` says whether it changed something. Whatever it was, the
   * audit trail gets the same entry: it is permanent, and which checkup it was, or that one was
   * about sexual health, is nobody's business.
   */
  async #change(meta: Meta, fn: (tx: Tx) => Promise<boolean>): Promise<Checkups> {
    const { userId, clientIp } = meta;
    return this.db.run(userId, async (tx) => {
      await lockOwnProfile(tx, userId);
      if (await fn(tx)) {
        await this.audit.write(
          {
            eventType: "record.updated",
            subjectId: userId,
            actorUserId: userId,
            targetUserId: userId,
            fromState: "saved",
            toState: "saved",
            metadata: { kind: "checkups" },
            policyVersion: POLICY_VERSION,
            requestSource: "api",
            clientIp,
          },
          tx,
        );
      }
      return this.#listOf(tx, userId);
    });
  }

  /** The row of a checkup. One of ours gets it with the first thing that is said about it. */
  async #idOf(tx: Tx, userId: string, checkup: string, test: CheckupTest | null = null) {
    const rule = CheckupRuleId.safeParse(checkup).data;
    const saved = await tx.checkup.findFirst({
      where: rule ? { userId, rule } : { userId, id: checkup, rule: null },
      select: { id: true },
    });
    const { rules } = await this.#rulesOf(tx, userId);
    const known = rules?.find(({ id }) => id === rule);
    // A suggestion that they don't get can't be answered.
    if (!saved && !known) throw new NotFoundException();
    if (test && !(known && hasTest(known, test))) {
      throw new UnprocessableEntityException({ error: "wrong_test" });
    }
    if (saved) return saved.id;
    const created = await tx.checkup.create({ data: { userId, rule }, select: { id: true } });
    return created.id;
  }

  async #rulesOf(tx: ReadTx, userId: string) {
    const { country } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { country: true },
    });
    return rulesFor({ country, isTestVersion: this.#isTestVersion });
  }

  /**
   * Tells of a day whether a checkup becomes due on it, by what is known now. One that the
   * person hides doesn't count. For reminders, which don't say which one it is.
   */
  async becomesDueOn(tx: ReadTx, userId: string): Promise<(day: string) => boolean> {
    const { checkupsOn } = await this.#scheduleOf(tx, userId);
    const seen = new Map<string, string[]>();
    const dueOn = (day: string) => {
      const known = seen.get(day);
      if (known) return known;
      const due = checkupsOn(day)
        .filter(({ status, isHidden }) => !isHidden && ["due", "overdue"].includes(status))
        .map(({ id }) => id);
      seen.set(day, due);
      return due;
    };
    return (day) => {
      const before = dueOn(addDays(day, -1));
      return dueOn(day).some((id) => !before.includes(id));
    };
  }

  async #listOf(tx: ReadTx, userId: string): Promise<Checkups> {
    const { timezone, suggestions, rules, choices, checkupsOn } = await this.#scheduleOf(
      tx,
      userId,
    );
    return {
      suggestions,
      hasUnreviewed: rules?.some(({ review }) => review === null) ?? false,
      sexualHealth: {
        isOn: choices?.sexualHealth ?? false,
        isSexuallyActive: choices?.isSexuallyActive ?? null,
        hasHigherChance: choices?.hasHigherChance ?? null,
      },
      checkups: checkupsOn(todayIn(timezone)),
    };
  }

  /** All that the schedule goes by, and the schedule as it is on a day. */
  async #scheduleOf(tx: ReadTx, userId: string) {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { dateOfBirth: true, timezone: true },
    });
    const { suggestions, rules } = await this.#rulesOf(tx, userId);
    const { answers, familyHistory } = await profileOf(tx, userId);
    const choices = await tx.checkupChoices.findUnique({ where: { userId } });
    const saved = await tx.checkup.findMany({
      where: { userId },
      include: { done: true },
      orderBy: { createdAt: "asc" },
    });
    // Nobody has a ready account without a birth date (see account-state.ts).
    const dateOfBirth = dayOf(user.dateOfBirth);
    if (dateOfBirth === null) throw new ConflictException({ error: "no_birth_date" });
    const known = {
      person: {
        dateOfBirth,
        answers: answers as HealthAnswers,
        relatives: familyHistory.map(({ condition }) => condition as FamilyCondition),
        isSexuallyActive: choices?.isSexuallyActive ?? null,
        hasHigherChance: choices?.hasHigherChance ?? null,
      },
      saved: saved.map(toSaved),
      rules,
      showsSexualHealth: choices?.sexualHealth ?? false,
    };
    const checkupsOn = (today: string) => schedule({ today, ...known });
    return { timezone: user.timezone, suggestions, rules, choices, checkupsOn };
  }
}

const hasTest = ({ every }: Rule, test: CheckupTest): boolean =>
  typeof every !== "string" && every.some(({ byTest }) => byTest && Object.hasOwn(byTest, test));

/** A date for the next one that is over already is a slip. */
function requireToCome(nextOn: string | null | undefined): void {
  if (nextOn && nextOn < dayAway(-12)) throw new UnprocessableEntityException({ error: "past" });
}

/**
 * The next date, and since when it stands: today, or `doneOn` if that is later. It can be, with
 * only a year, or where it is tomorrow already. A checkup doesn't use up the date it came with.
 */
async function nextDate(tx: Tx, id: string, nextOn: string | null, doneOn = "") {
  const { timezone } = await tx.user.findUniqueOrThrow({
    where: { id },
    select: { timezone: true },
  });
  const today = todayIn(timezone);
  const setOn = doneOn > today ? doneOn : today;
  return { nextOn: toDate(nextOn), nextSetOn: nextOn ? toDate(setOn) : null };
}

type Row = Prisma.CheckupGetPayload<{ include: { done: true } }>;

function toSaved({
  id,
  rule,
  name,
  intervalMonths,
  nextOn,
  nextSetOn,
  isHidden,
  done,
}: Row): Saved {
  return {
    // One of ours has the same ID before anything was said about it.
    id: rule ?? id,
    ...{ rule, name, intervalMonths, isHidden },
    nextOn: dayOf(nextOn),
    nextSetOn: dayOf(nextSetOn),
    done: done.map(({ id: doneId, doneOn, test }) => ({
      id: doneId,
      on: {
        value: doneOn,
        precision: PRECISIONS[doneOn.length as keyof typeof PRECISIONS],
      },
      test: test as CheckupTest | null,
    })),
  };
}
