import { randomBytes } from "node:crypto";

import { POLICY_VERSION } from "@familia/consent-engine";
import { sha256 } from "@familia/crypto";
import { openCountries, testersOnly, usualUnits } from "@familia/domain";
import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { acceptText } from "../account/agreements";
import { displayName, refusedForAge, requireNewest } from "../account/rules";
import { AuditService } from "../audit/audit.service";
import { SystemDbService } from "../common/system-db.service";
import { EmailService } from "../email/email.service";

import { deviceName } from "./device-name";
import { JwtService } from "./jwt.service";
import { OtpService } from "./otp.service";
import { lockPerson } from "./person-lock";
import { webSessionExpiry } from "./session.service";
import { type SecondStepMethod, TotpService } from "./totp.service";

import type { SignInMeta } from "./device";
import type { ConfirmSignupDto, SecondStepDto, VerifySigninDto } from "./dto";
import type { CompleteSignupDto } from "../account/dto";
import type { Prisma } from "@prisma/client";

type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  accessTtlSeconds: number;
};

/** The emailed code was right, but this person also uses an authenticator app. */
export type SecondStepNeeded = { secondStep: true; challengeId: string };

type Meta = SignInMeta & { secondStep?: SecondStepMethod };

type Account = { id: string; email: string | null; timezone: string | null };

/** Why there is no account. The answer has no more than this. */
export type SignupRefusal =
  | "no_signup"
  /** The browser has a confirmation, but for another address than the page shows. */
  | "signup_replaced"
  | "account_exists"
  | "adults_only"
  /** Under 13, where people from 13 to 17 can sign up. */
  | "too_young"
  | "country_closed";

/** Creates a session, in the transaction that signs someone in. */
type Issue<T> = (tx: Prisma.TransactionClient, user: Account, meta: Meta) => Promise<T>;

// One message for every reason, so that a guess learns nothing.
const INVALID_CODE = "that code is wrong, expired or already used";

// "There is no account" messages, per address.
const MAX_NO_ACCOUNT_EMAILS_PER_HOUR = 3;

@Injectable()
export class AuthService {
  constructor(
    private readonly db: SystemDbService,
    private readonly otp: OtpService,
    private readonly totp: TotpService,
    private readonly email: EmailService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  async startSignup(args: {
    email: string;
    ipAddress?: string | null;
  }): Promise<{ challengeId: string }> {
    const { challengeId, code } = await this.otp.issue({ ...args, purpose: "signup" });
    await this.email.sendOtp({ to: args.email, code, purpose: "signup" });
    return { challengeId };
  }

  /**
   * Must not reveal who has an account. For any address it makes the same
   * queries, sends one email and returns the same body, and a failed email is
   * the same error. Only the person who reads that mailbox learns the answer.
   */
  async startSignin(args: {
    email: string;
    ipAddress?: string | null;
  }): Promise<{ challengeId: string }> {
    // Saved before counting, so that requests arriving together count each other.
    const { challengeId, code } = await this.otp.issue({ ...args, purpose: "signin" });
    const started = await this.otp.signinsStartedLastHour(args.email);
    const user = await this.db.user.findUnique({
      where: { email: args.email },
      select: { id: true },
    });

    if (user) {
      await this.email.sendOtp({ to: args.email, code, purpose: "signin" });
    } else {
      const allowed = started <= MAX_NO_ACCOUNT_EMAILS_PER_HOUR;
      await this.email.sendNoAccount({ to: allowed ? args.email : null });
    }
    return { challengeId };
  }

  /**
   * The emailed code was right: the person can go on to their details. Nothing but the
   * address is kept until those are complete. The token belongs in the sign-up cookie.
   */
  async confirmSignup(dto: ConfirmSignupDto, meta: SignInMeta): Promise<string> {
    const email = await this.verifyCode(dto, "signup");
    // Only someone who reads that mailbox gets this far.
    if (await this.hasAccount(this.db, email)) {
      throw new ConflictException({ error: "account_exists" });
    }
    return this.otp.confirmEmail({ email, ipAddress: meta.ipAddress });
  }

  /**
   * Makes the account, or says why not. A reason other than `text_changed` and
   * `signup_replaced` ends the sign-up: another birth date or country needs a new code. The
   * row of the emailed code stays for a day, because a refusal must not make up for wrong
   * guesses.
   */
  async completeWebSignup(
    token: string,
    dto: CompleteSignupDto,
    meta: SignInMeta,
  ): Promise<{ userId: string; token: string } | { error: SignupRefusal }> {
    // The account, its profile, agreements, first session and their audit entries: all or
    // nothing, so a failure never leaves an account that is only partly set up.
    return this.db.$transaction(async (tx) => {
      const email = await this.otp.lockConfirmedEmail(tx, token);
      if (!email) return { error: "no_signup" };
      // First, because the rest is about someone else than whose confirmation this is.
      if (email !== dto.email) return { error: "signup_replaced" };
      const error = await this.whyNoAccount(tx, email, dto);
      if (error) {
        // All of them, or another browser could go on with other answers.
        await this.otp.forgetConfirmations(tx, email);
        // Returned, not thrown, so that they stay forgotten.
        return { error };
      }
      requireNewest(dto.accept);
      await this.otp.forgetConfirmedEmail(token, tx);
      return this.signUp(tx, email, dto, meta);
    });
  }

  private async whyNoAccount(
    tx: Prisma.TransactionClient,
    email: string,
    { dateOfBirth, country, timezone }: CompleteSignupDto,
  ): Promise<SignupRefusal | null> {
    // Another sign-up for this address was faster.
    if (await this.hasAccount(tx, email)) return "account_exists";
    const tooYoung = refusedForAge(
      { dateOfBirth, timezone, country },
      { testersOnly: testersOnly(this.config.get("TESTERS_ONLY")) },
    );
    if (tooYoung) return tooYoung;
    const open = openCountries(this.config.get("OPEN_COUNTRIES"));
    return open.includes(country) ? null : "country_closed";
  }

  /** For phones: returns bearer tokens. */
  async completeSignin(
    dto: VerifySigninDto,
    meta: SignInMeta,
  ): Promise<({ userId: string } & SessionTokens) | SecondStepNeeded> {
    return this.signIn(dto, meta, this.issueTokens);
  }

  async finishSignin(
    dto: SecondStepDto,
    meta: SignInMeta,
  ): Promise<{ userId: string } & SessionTokens> {
    return this.finishSignIn(dto, meta, this.issueTokens);
  }

  /** For browsers: `token` belongs in the session cookie and nowhere else. */
  async completeWebSignin(
    dto: VerifySigninDto,
    meta: SignInMeta,
  ): Promise<{ userId: string; token: string } | SecondStepNeeded> {
    return this.signIn(dto, meta, this.issueWebToken);
  }

  async finishWebSignin(
    dto: SecondStepDto,
    meta: SignInMeta,
  ): Promise<{ userId: string; token: string }> {
    return this.finishSignIn(dto, meta, this.issueWebToken);
  }

  private async signUp(
    tx: Prisma.TransactionClient,
    email: string,
    dto: CompleteSignupDto,
    meta: SignInMeta,
  ): Promise<{ userId: string; token: string }> {
    const user = await tx.user.create({
      data: {
        email,
        firstName: dto.firstName,
        lastName: dto.lastName ?? null,
        dateOfBirth: new Date(dto.dateOfBirth),
        country: dto.country,
        preferredUnits: usualUnits(dto.country),
        timezone: dto.timezone ?? null,
      },
    });
    // The user's own self-profile. createMany because create also reads the new
    // row back, and the sign-in role may not read profiles.
    await tx.profile.createMany({
      data: {
        kind: "self",
        ownerUserId: user.id,
        displayName: displayName(user),
        dateOfBirth: user.dateOfBirth,
      },
    });
    await this.audit.write(
      {
        eventType: "user.created",
        subjectId: user.id,
        actorUserId: user.id,
        targetUserId: user.id,
        fromState: null,
        toState: "active",
        metadata: { via: "signup" },
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp: meta.ipAddress,
      },
      tx,
    );
    // Whose agreements these are.
    await tx.$executeRaw`SELECT set_config('app.current_user_id', ${user.id}, true)`;
    for (const kind of ["terms", "health_data"] as const) {
      // eslint-disable-next-line security/detect-object-injection -- one of two names
      const agreed = { kind, version: dto.accept[kind] };
      await acceptText(tx, this.audit, { userId: user.id, ...agreed, clientIp: meta.ipAddress });
    }
    return { userId: user.id, ...(await this.issueWebToken(tx, user, meta)) };
  }

  private async signIn<T>(
    dto: VerifySigninDto,
    meta: SignInMeta,
    issue: Issue<T>,
  ): Promise<({ userId: string } & T) | SecondStepNeeded> {
    const email = await this.verifyCode(dto, "signin");
    const user = await this.db.user.findUnique({ where: { email } });
    // Nobody was sent this code, so it was guessed. Say nothing more than that.
    if (!user) throw new UnauthorizedException(INVALID_CODE);

    const result = await this.db.$transaction(async (tx) => {
      await lockPerson(tx, user.id);
      if (await this.totp.isOn(tx, user.id)) {
        const challengeId = await this.totp.startSignIn(tx, user.id, meta.ipAddress);
        return { secondStep: true as const, challengeId };
      }
      // Undoing the second step ends emailed codes, this one too if it was waiting.
      const stillGood = await tx.authChallenge.count({
        where: { id: dto.challengeId, expiresAt: { gt: new Date() } },
      });
      if (stillGood === 0) throw new UnauthorizedException(INVALID_CODE);
      return this.issueAndCheckDevice(tx, user, meta, issue);
    });
    return "secondStep" in result ? result : this.signedIn(user, meta, result);
  }

  /** The second step. The session is made in the transaction that uses the code. */
  private async finishSignIn<T>(
    dto: SecondStepDto,
    meta: SignInMeta,
    issue: Issue<T>,
  ): Promise<{ userId: string } & T> {
    const { userId } =
      (await this.db.authChallenge.findUnique({ where: { id: dto.challengeId } })) ?? {};
    const user = userId && (await this.db.user.findUnique({ where: { id: userId } }));
    if (!user) throw new UnauthorizedException({ error: "sign_in_again" });

    const result = await this.db.$transaction(async (tx) => {
      await lockPerson(tx, user.id);
      const args = { ...dto, userId: user.id, ipAddress: meta.ipAddress };
      const checked = await this.totp.check(tx, args);
      // Returned, not thrown, so that the attempt stays counted.
      if ("error" in checked) return checked;
      return this.issueAndCheckDevice(tx, user, { ...meta, secondStep: checked.method }, issue);
    });
    if ("error" in result) {
      if (result.limitReached) this.totp.reportGuesses(user.email);
      throw new UnauthorizedException({ error: result.error });
    }
    return this.signedIn(user, meta, result);
  }

  private async issueAndCheckDevice<T>(
    tx: Prisma.TransactionClient,
    user: Account,
    meta: Meta,
    issue: Issue<T>,
  ): Promise<{ issued: T; newDevice: boolean }> {
    const known =
      meta.deviceId !== null &&
      (await tx.session.count({
        where: { userId: user.id, deviceIdHash: sha256(meta.deviceId) },
      })) > 0;
    const issued = await issue(tx, user, meta);
    if (!known) {
      await this.audit.write(
        {
          eventType: "security.new_device_signin",
          subjectId: user.id,
          actorUserId: user.id,
          targetUserId: user.id,
          fromState: null,
          toState: null,
          metadata: {},
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.ipAddress,
        },
        tx,
      );
    }
    return { issued, newDevice: !known };
  }

  private signedIn<T>(
    user: Account,
    meta: SignInMeta,
    result: { issued: T; newDevice: boolean },
  ): { userId: string } & T {
    // Not awaited: signing in must not wait for this email, or fail because of it.
    if (result.newDevice && user.email) {
      const { browser, system } = deviceName(meta.userAgent);
      void this.email.notifyNewDevice({
        to: user.email,
        timezone: user.timezone,
        app: meta.kind === "app",
        browser,
        system,
      });
    }
    return { userId: user.id, ...result.issued };
  }

  async refresh(
    refreshToken: string,
    meta: { ipAddress: string | null; userAgent: string | null },
  ): Promise<SessionTokens> {
    const hash = this.jwt.hashRefreshToken(refreshToken);
    const session = await this.db.session.findUnique({ where: { refreshTokenHash: hash } });
    if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("invalid refresh token");
    }
    // Rotate: revoke the old session and mint a new one.
    const newToken = this.jwt.generateRefreshToken();
    const user = await this.db.user.findUnique({ where: { id: session.userId } });
    if (!user) throw new UnauthorizedException("user not found");

    const updated = await this.db.$transaction(async (tx) => {
      await lockPerson(tx, session.userId);
      // It may have been ended since the check above: a phone that someone signs
      // out from another device must not get a new session.
      const { count } = await tx.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (count === 0) throw new UnauthorizedException("invalid refresh token");
      return tx.session.create({
        data: {
          userId: session.userId,
          refreshTokenHash: newToken.hash,
          deviceLabel: session.deviceLabel,
          deviceIdHash: session.deviceIdHash,
          // As it was: renewing does not show who is asking.
          freshAuthAt: session.freshAuthAt,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          expiresAt: newToken.expiresAt,
        },
      });
    });

    const accessToken = this.jwt.signAccessToken({
      sub: user.id,
      sid: updated.id,
      email: user.email,
    });

    return {
      accessToken,
      refreshToken: newToken.token,
      accessTtlSeconds: this.jwt.accessTtl,
    };
  }

  async signout(args: { sessionId: string; userId: string; ipAddress?: string | null }) {
    await this.db.$transaction(async (tx) => {
      await lockPerson(tx, args.userId);
      const { count } = await tx.session.updateMany({
        where: { id: args.sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (count === 0) return; // ended while this waited
      await this.audit.write(
        {
          eventType: "auth.signed_out",
          subjectId: args.sessionId,
          actorUserId: args.userId,
          targetUserId: args.userId,
          fromState: "active",
          toState: "revoked",
          metadata: {},
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: args.ipAddress ?? null,
        },
        tx,
      );
    });
  }

  // ─── helpers ────────────────────────────────────────────────────────────

  private async hasAccount(db: Prisma.TransactionClient, email: string): Promise<boolean> {
    return (await db.user.count({ where: { email } })) > 0;
  }

  /** The email address that the code was sent to. */
  private async verifyCode(
    dto: { challengeId: string; code: string },
    purpose: "signup" | "signin",
  ): Promise<string> {
    const verified = await this.otp.verify({
      challengeId: dto.challengeId,
      code: dto.code,
      purpose,
    });
    if (!verified) throw new UnauthorizedException(INVALID_CODE);
    return verified.email;
  }

  private readonly issueTokens: Issue<SessionTokens> = async (tx, user, meta) => {
    const refresh = this.jwt.generateRefreshToken();
    const sessionId = await this.createSession(tx, user, meta, {
      refreshTokenHash: refresh.hash,
      expiresAt: refresh.expiresAt,
    });
    return {
      accessToken: this.jwt.signAccessToken({ sub: user.id, sid: sessionId, email: user.email }),
      refreshToken: refresh.token,
      accessTtlSeconds: this.jwt.accessTtl,
    };
  };

  private readonly issueWebToken: Issue<{ token: string }> = async (tx, user, meta) => {
    const token = randomBytes(32).toString("base64url");
    await this.createSession(tx, user, meta, {
      webTokenHash: sha256(token),
      expiresAt: webSessionExpiry(),
    });
    return { token };
  };

  private async createSession(
    tx: Prisma.TransactionClient,
    user: Account,
    meta: Meta,
    token:
      | { refreshTokenHash: string; expiresAt: Date }
      | { webTokenHash: string; expiresAt: Date },
  ): Promise<string> {
    const session = await tx.session.create({
      data: {
        userId: user.id,
        ...token,
        deviceLabel: meta.userAgent?.slice(0, 100) ?? null,
        deviceIdHash: meta.deviceId === null ? null : sha256(meta.deviceId),
        freshAuthAt: new Date(),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });
    await this.audit.write(
      {
        eventType: "auth.signed_in",
        subjectId: session.id,
        actorUserId: user.id,
        targetUserId: user.id,
        fromState: null,
        toState: "active",
        metadata: meta.secondStep ? { secondStep: meta.secondStep } : {},
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp: meta.ipAddress,
      },
      tx,
    );
    return session.id;
  }
}
