// What a person can do with their own account once it exists: finish it, change it, and
// agree to our texts or take that back. AuthService makes new accounts.
//
// UserDbService.run() would refuse most of this, and two at once would wait for each other,
// because it all changes the person's own row. So each method locks that row itself, before
// anything else, and then checks the state.

import { isDeepStrictEqual } from "node:util";

import { POLICY_VERSION } from "@familia/consent-engine";
import { ageGroup, openCountries, testersOnly, usualUnits } from "@familia/domain";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { EmailService } from "../email/email.service";

import { ACCOUNT_STATE_FIELDS, accountNotReady, stateOf } from "./account-state";
import { acceptText } from "./agreements";
import { displayName, isAdult, refusedForAge, requireNewest } from "./rules";

import type { AcceptTextDto, ChangeAccountDto, SetUpAccountDto } from "./dto";
import type { AccountState, AuditEventType } from "@familia/domain";
import type { Prisma } from "@prisma/client";

type Meta = { userId: string; clientIp: string | null };
type Tx = Prisma.TransactionClient;
type Account = Awaited<ReturnType<typeof lockAccount>>;
type Details = Omit<ChangeAccountDto, "dateOfBirth"> & { dateOfBirth?: Date | undefined };

@Injectable()
export class AccountService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly email: EmailService,
  ) {}

  /** For an account from before we asked for these, or when a new text needs agreement. */
  async setUp(dto: SetUpAccountDto, meta: Meta): Promise<void> {
    let teens: string[] = [];
    const refused = await this.db.runForAnyAccount(meta.userId, async (tx) => {
      const user = await lockAccount(tx, meta.userId);
      const state = stateOf(user);
      if (state === "ready") throw new ConflictException({ error: "already_set_up" });
      requireState(state, ["needs_details", "needs_consent"]);

      const { accept, dateOfBirth, ...rest } = dto;
      requireSameBirthDate(user, dateOfBirth);
      const timezone = dto.timezone ?? user.timezone;
      // Only the first time. Someone who has moved since then keeps their account.
      const first = user.country === null;
      // As in change(). They may be the guardian of a teen.
      if (!first && !isMinor(user) && !isAdult(dateOfBirth, timezone)) {
        throw new UnprocessableEntityException({ error: "adults_only" });
      }
      // Not again for a teen who was let in before and only agrees to a new text. An account
      // from before we asked has no country yet, so it is refused like a new one.
      const wasLetIn = !first && ageOf(user) === "teen";
      const tooYoung = wasLetIn
        ? null
        : refusedForAge(
            { dateOfBirth, timezone, country: dto.country },
            { testersOnly: testersOnly(this.config.get("TESTERS_ONLY")) },
          );
      if (tooYoung) {
        // Returned, not thrown, so that the restriction is saved.
        teens = await this.restrict(tx, "under_18", meta);
        return tooYoung;
      }
      if (first && !openCountries(this.config.get("OPEN_COUNTRIES")).includes(dto.country)) {
        teens = await this.restrict(tx, "country_closed", meta);
        return "country_closed";
      }

      requireNewest(accept);
      const units = first ? { preferredUnits: usualUnits(dto.country) } : {};
      await this.save(tx, user, { ...rest, ...units, dateOfBirth: new Date(dateOfBirth) }, meta);
      for (const kind of ["terms", "health_data"] as const) {
        // eslint-disable-next-line security/detect-object-injection -- one of two names
        await acceptText(tx, this.audit, { ...meta, kind, version: accept[kind] });
      }
      return null;
    });
    this.tellTeens(teens);
    if (refused) throw new ForbiddenException({ error: refused });
  }

  async change(dto: ChangeAccountDto, meta: Meta): Promise<void> {
    await this.db.runForAnyAccount(meta.userId, async (tx) => {
      const user = await lockAccount(tx, meta.userId);
      requireState(stateOf(user), ["ready"]);
      const { dateOfBirth, ...rest } = dto;
      if (dateOfBirth) requireSameBirthDate(user, dateOfBirth);
      if (dateOfBirth && !isMinor(user) && !isAdult(dateOfBirth, dto.timezone ?? user.timezone)) {
        throw new UnprocessableEntityException({ error: "adults_only" });
      }
      const born = dateOfBirth ? { dateOfBirth: new Date(dateOfBirth) } : {};
      await this.save(tx, user, { ...rest, ...oneGenderAnswer(dto), ...born }, meta);
    });
  }

  /** Without an entry in the audit trail: it says nothing that the person changed. */
  async endSensitiveNotice(userId: string): Promise<void> {
    await this.db.runForAnyAccount(userId, async (tx) => {
      requireState(stateOf(await lockAccount(tx, userId)), ["ready"]);
      await tx.user.updateMany({
        where: { id: userId, sensitiveNoticeAt: { not: null } },
        data: { sensitiveNoticeAt: null },
      });
    });
  }

  /** Also to agree again after withdrawing. */
  async accept({ kind, version }: AcceptTextDto, meta: Meta): Promise<void> {
    requireNewest({ [kind]: version });
    await this.db.runForAnyAccount(meta.userId, async (tx) => {
      const state = stateOf(await lockAccount(tx, meta.userId));
      // Without their details it is not known whether they may have an account.
      requireState(state, ["ready", "needs_consent", "consent_withdrawn", "needs_guardian"]);
      await acceptText(tx, this.audit, { ...meta, kind, version });
    });
  }

  /**
   * Possible in every state. After withdrawing `health_data` the records stay, and nobody can
   * open them. Either one ends every membership and request in families. Withdrawing
   * `health_data` also ends what they confirmed as the guardian of a teen.
   */
  async withdraw(kind: "health_data" | "family_name_age", meta: Meta): Promise<void> {
    const teens = await this.db.runForAnyAccount(meta.userId, async (tx) => {
      const { consentRecords } = await lockAccount(tx, meta.userId);
      const last = consentRecords
        .filter((record) => record.kind === kind && record.withdrawnAt === null)
        .at(-1);
      if (!last) return [];
      await tx.$queryRaw`SELECT app.withdraw_consent(${kind})`;
      const ended = kind === "health_data" ? await endGuardianLinks(tx) : [];
      await leaveAllFamilies(tx);
      await this.write(tx, "consent.withdrawn", { kind, version: last.version }, meta);
      return ended;
    });
    this.tellTeens(teens);
  }

  /** Not awaited: it is saved, whatever becomes of the emails. */
  private tellTeens(addresses: string[]): void {
    for (const to of addresses) void this.email.notifyGuardianEnded({ to });
  }

  /** Saves what is different, here and on the person's own profile, which has copies. */
  private async save(tx: Tx, user: Account, details: Details, meta: Meta): Promise<void> {
    const changed = Object.entries(details).filter(
      ([field, value]) =>
        value !== undefined && !isDeepStrictEqual(value, user[field as keyof Details]),
    );
    if (changed.length === 0) return;
    const now = await tx.user.update({
      where: { id: user.id },
      data: Object.fromEntries(changed),
    });
    await tx.profile.updateMany({
      where: { ownerUserId: user.id, kind: "self" },
      data: { displayName: displayName(now), dateOfBirth: now.dateOfBirth },
    });
    // Which of the two it was would say what they answered.
    const names = changed.map(([field]) => (field === "genderDeclined" ? "genderIdentity" : field));
    const fields = [...new Set(names)];
    await this.write(tx, "account.details_changed", { fields }, meta);
  }

  /**
   * The log and the person are not told why, and the birth date is not kept. Returns where to
   * tell the teens whose guardian they were.
   */
  private async restrict(
    tx: Tx,
    restrictedReason: "under_18" | "country_closed",
    meta: Meta,
  ): Promise<string[]> {
    const { userId } = meta;
    const data = { dateOfBirth: null };
    await tx.user.update({ where: { id: userId }, data });
    await tx.$queryRaw`SELECT app.restrict_my_account(${restrictedReason})`;
    const teens = await endGuardianLinks(tx);
    await leaveAllFamilies(tx);
    await tx.profile.updateMany({ where: { ownerUserId: userId, kind: "self" }, data });
    await this.write(tx, "account.restricted", {}, meta);
    return teens;
  }

  private async write(
    tx: Tx,
    eventType: AuditEventType,
    metadata: Record<string, unknown>,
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
        metadata,
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp,
      },
      tx,
    );
  }
}

/** Each of the two answers about gender takes the other one back. */
function oneGenderAnswer({ genderIdentity, genderDeclined }: ChangeAccountDto): Partial<Details> {
  if (genderDeclined) return { genderIdentity: null };
  return genderIdentity ? { genderDeclined: false } : {};
}

const dayOf = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

/** Null without a birth date. */
const ageOf = (user: Pick<Account, "dateOfBirth" | "timezone">) => {
  const day = dayOf(user.dateOfBirth);
  return day && ageGroup(day, user.timezone);
};

const isMinor = (user: Pick<Account, "dateOfBirth" | "timezone">): boolean => {
  const age = ageOf(user);
  return age !== null && age !== "adult";
};

/** Under 18 it stays what it was, or a teen could make themself an adult. The database agrees. */
function requireSameBirthDate(user: Account, dateOfBirth: string): void {
  if (isMinor(user) && dateOfBirth !== dayOf(user.dateOfBirth)) {
    throw new UnprocessableEntityException({ error: "birth_date_locked" });
  }
}

/** The account, which nothing else changes until the transaction ends. */
async function lockAccount(tx: Tx, userId: string) {
  await tx.$executeRaw`SELECT 1 FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
  return tx.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      consentRecords: { orderBy: { acceptedAt: "asc" } },
      guardians: ACCOUNT_STATE_FIELDS.guardians,
    },
  });
}

/** As AuthGuard does. It may have changed since AuthGuard looked. */
function requireState(state: AccountState, allowed: AccountState[]): void {
  if (!allowed.includes(state)) {
    throw accountNotReady(state);
  }
}

/** The database writes the audit entries for sharing that this ends. */
async function leaveAllFamilies(tx: Tx): Promise<void> {
  await tx.$queryRaw`SELECT app.leave_all_families()`;
}

/** What I confirmed as a guardian. Returns where to tell the teens, whose accounts are paused. */
async function endGuardianLinks(tx: Tx): Promise<string[]> {
  const ended = await tx.$queryRaw<{ tell: string | null }[]>`
    SELECT * FROM app.end_my_guardian_links(${POLICY_VERSION})`;
  return ended.flatMap(({ tell }) => tell ?? []);
}
