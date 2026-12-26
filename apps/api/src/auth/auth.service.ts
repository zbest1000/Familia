import { POLICY_VERSION } from "@familia/consent-engine";
import { ConflictException, Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { AuditService } from "../audit/audit.service";
import { SystemDbService } from "../common/system-db.service";
import { EmailService } from "../email/email.service";

import { JwtService } from "./jwt.service";
import { OtpService } from "./otp.service";

import type { VerifySigninDto, VerifySignupDto } from "./dto";

type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  accessTtlSeconds: number;
};

// One message for every reason, so that a guess learns nothing.
const INVALID_CODE = "that code is wrong, expired or already used";

const ACCOUNT_EXISTS = "an account with that email already exists; sign in instead";

// "There is no account" messages, per address.
const MAX_NO_ACCOUNT_EMAILS_PER_HOUR = 3;

@Injectable()
export class AuthService {
  private readonly log = new Logger("AuthService");

  constructor(
    private readonly db: SystemDbService,
    private readonly otp: OtpService,
    private readonly email: EmailService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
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

  async completeSignup(
    dto: VerifySignupDto,
    meta: { ipAddress?: string | null; userAgent?: string | null },
  ): Promise<{ userId: string } & SessionTokens> {
    const email = await this.verifyCode(dto, "signup");
    const existing = await this.db.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException(ACCOUNT_EXISTS);

    // The account, its profile, its first session and their audit entries: all or
    // nothing, so a failure never leaves an account that is only partly set up.
    return this.db.$transaction(async (tx) => {
      const user = await tx.user
        .create({
          data: {
            email,
            firstName: dto.firstName,
            lastName: dto.lastName ?? null,
            dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
            timezone: dto.timezone ?? null,
          },
        })
        .catch((err: unknown) => {
          // Another sign-up for this address got in after the check above.
          throw isUniqueViolation(err) ? new ConflictException(ACCOUNT_EXISTS) : err;
        });
      // The user's own self-profile. createMany because create also reads the new
      // row back, and the sign-in role may not read profiles.
      await tx.profile.createMany({
        data: {
          kind: "self",
          ownerUserId: user.id,
          displayName: [user.firstName, user.lastName].filter(Boolean).join(" ").trim(),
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
          clientIp: meta.ipAddress ?? null,
        },
        tx,
      );
      return { userId: user.id, ...(await this.issueSession(tx, user.id, user.email, meta)) };
    });
  }

  async completeSignin(
    dto: VerifySigninDto,
    meta: { ipAddress?: string | null; userAgent?: string | null },
  ): Promise<{ userId: string } & SessionTokens> {
    const email = await this.verifyCode(dto, "signin");
    const user = await this.db.user.findUnique({ where: { email } });
    // Nobody was sent this code, so it was guessed. Say nothing more than that.
    if (!user) throw new UnauthorizedException(INVALID_CODE);

    const tokens = await this.db.$transaction((tx) =>
      this.issueSession(tx, user.id, user.email, meta),
    );
    return { userId: user.id, ...tokens };
  }

  async refresh(
    refreshToken: string,
    meta: { ipAddress?: string | null; userAgent?: string | null },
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
      await tx.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      return tx.session.create({
        data: {
          userId: session.userId,
          refreshTokenHash: newToken.hash,
          deviceLabel: session.deviceLabel,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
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
      await tx.session.update({
        where: { id: args.sessionId },
        data: { revokedAt: new Date() },
      });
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

  // ─── used by AuthGuard on every signed-in request ───────────────────────

  async isSessionActive(sessionId: string, userId: string): Promise<boolean> {
    const session = await this.db.session.findUnique({ where: { id: sessionId } });
    return session !== null && !session.revokedAt && session.userId === userId;
  }

  /** Best effort: never throws. */
  async touchSession(sessionId: string): Promise<void> {
    try {
      await this.db.session.updateMany({
        where: { id: sessionId },
        data: { lastSeenAt: new Date() },
      });
    } catch (err) {
      this.log.warn(`could not update last-seen: ${(err as Error).message}`);
    }
  }

  // ─── helpers ────────────────────────────────────────────────────────────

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

  private async issueSession(
    tx: Prisma.TransactionClient,
    userId: string,
    email: string | null,
    meta: { ipAddress?: string | null; userAgent?: string | null },
  ): Promise<SessionTokens> {
    const refresh = this.jwt.generateRefreshToken();
    const session = await tx.session.create({
      data: {
        userId,
        refreshTokenHash: refresh.hash,
        deviceLabel: meta.userAgent?.slice(0, 100) ?? null,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        expiresAt: refresh.expiresAt,
      },
    });
    const accessToken = this.jwt.signAccessToken({
      sub: userId,
      sid: session.id,
      email,
    });
    await this.audit.write(
      {
        eventType: "auth.signed_in",
        subjectId: session.id,
        actorUserId: userId,
        targetUserId: userId,
        fromState: null,
        toState: "active",
        metadata: {},
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp: meta.ipAddress ?? null,
      },
      tx,
    );
    return {
      accessToken,
      refreshToken: refresh.token,
      accessTtlSeconds: this.jwt.accessTtl,
    };
  }
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}
