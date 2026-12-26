import { POLICY_VERSION } from "@familia/consent-engine";
import { ConflictException, Injectable, Logger, UnauthorizedException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { SystemDbService } from "../common/system-db.service";

import { JwtService } from "./jwt.service";
import { OtpService, type OtpVerifyResult } from "./otp.service";

import type { VerifySigninDto, VerifySignupDto } from "./dto";
import type { Prisma } from "@prisma/client";

type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  accessTtlSeconds: number;
};

@Injectable()
export class AuthService {
  private readonly log = new Logger("AuthService");

  constructor(
    private readonly db: SystemDbService,
    private readonly otp: OtpService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
  ) {}

  async startSignup(args: { email: string; ipAddress?: string | null }) {
    return this.otp.issue({ email: args.email, purpose: "signup", ipAddress: args.ipAddress });
  }

  async startSignin(args: { email: string; ipAddress?: string | null }) {
    // We deliberately don't reveal whether the email exists — issue a challenge
    // either way to avoid an enumeration oracle. Verification fails for unknown
    // emails when the OTP is verified.
    return this.otp.issue({ email: args.email, purpose: "signin", ipAddress: args.ipAddress });
  }

  async completeSignup(
    dto: VerifySignupDto,
    meta: { ipAddress?: string | null; userAgent?: string | null },
  ): Promise<{ userId: string } & SessionTokens> {
    const v = await this.otp.verify({ challengeId: dto.challengeId, code: dto.code });
    this.assertOtp(v, "signup");

    if (!v.email) throw new UnauthorizedException("challenge missing email");
    const email = v.email;
    const existing = await this.db.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException("an account with that email already exists; sign in instead");
    }

    // The account, its profile, its first session and their audit entries: all or
    // nothing, so a failure never leaves an account that is only partly set up.
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          firstName: dto.firstName,
          lastName: dto.lastName ?? null,
          dateOfBirth: dto.dateOfBirth ? new Date(dto.dateOfBirth) : null,
          timezone: dto.timezone ?? null,
        },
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
    const v = await this.otp.verify({ challengeId: dto.challengeId, code: dto.code });
    this.assertOtp(v, "signin");

    if (!v.email) throw new UnauthorizedException("challenge missing email");
    const email = v.email;
    const user = await this.db.user.findUnique({ where: { email } });
    if (!user) {
      // OTP verified but no account — nudge to signup.
      throw new UnauthorizedException("no account for that email");
    }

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

  private assertOtp(
    v: OtpVerifyResult,
    purpose: "signup" | "signin",
  ): asserts v is Extract<OtpVerifyResult, { ok: true }> {
    if (!v.ok) {
      throw new UnauthorizedException(`otp ${v.reason} (${purpose})`);
    }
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
