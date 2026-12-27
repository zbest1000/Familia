// Looking up, renewing, listing and ending sessions. AuthService creates them.
//
// The sign-in connection sees everyone's sessions, so every method here must
// check the owner itself.

import { POLICY_VERSION } from "@familia/consent-engine";
import { sha256 } from "@familia/crypto";
import { Injectable, Logger, NotFoundException } from "@nestjs/common";

import { ACCOUNT_STATE_FIELDS } from "../account/account-state";
import { AuditService } from "../audit/audit.service";
import { SystemDbService } from "../common/system-db.service";

import { deviceName } from "./device-name";
import { lockSession } from "./person-lock";

import type { RequestUser } from "./auth.types";
import type { Prisma, Session } from "@prisma/client";

export const WEB_SESSION_MS = 30 * 24 * 60 * 60_000;
const TOUCH_EVERY_MS = 5 * 60_000;

/** When a web session that is used now will end. */
export const webSessionExpiry = () => new Date(Date.now() + WEB_SESSION_MS);

/** Read together, so that checking each request's account takes no transaction of its own. */
const WITH_ACCOUNT = {
  user: { select: { email: true, ...ACCOUNT_STATE_FIELDS } },
} satisfies Prisma.SessionInclude;

export type SessionOfAccount = Prisma.SessionGetPayload<{ include: typeof WITH_ACCOUNT }>;

export type SessionSummary = {
  id: string;
  kind: "web" | "app";
  browser: string | null;
  system: string | null;
  signedInAt: Date;
  lastSeenAt: Date;
  current: boolean;
};

@Injectable()
export class SessionService {
  private readonly log = new Logger("SessionService");

  constructor(
    private readonly db: SystemDbService,
    private readonly audit: AuditService,
  ) {}

  /** A phone's session. How long it lasts is up to its tokens. */
  async findApp(sessionId: string, userId: string): Promise<SessionOfAccount | null> {
    const session = await this.db.session.findUnique({
      where: { id: sessionId },
      include: WITH_ACCOUNT,
    });
    return session && !session.revokedAt && session.userId === userId ? session : null;
  }

  async findWeb(token: string): Promise<SessionOfAccount | null> {
    const session = await this.db.session.findUnique({
      where: { webTokenHash: sha256(token) },
      include: WITH_ACCOUNT,
    });
    return session && !session.revokedAt && session.expiresAt > new Date() ? session : null;
  }

  /** Whether `touch` will record a use that happens now. */
  isDue(session: Session): boolean {
    return session.lastSeenAt.getTime() <= Date.now() - TOUCH_EVERY_MS;
  }

  /**
   * Records that a session was used, at most once every 5 minutes. A web session
   * then lasts 30 days from now. Best effort: never throws.
   */
  async touch(session: Session): Promise<void> {
    if (!this.isDue(session)) return;
    const now = new Date();
    const due = new Date(now.getTime() - TOUCH_EVERY_MS);
    try {
      await this.db.session.updateMany({
        // Checked again, because it may have ended or been renewed meanwhile.
        where: { id: session.id, revokedAt: null, lastSeenAt: { lte: due } },
        data: { lastSeenAt: now, ...(session.webTokenHash && { expiresAt: webSessionExpiry() }) },
      });
    } catch (err) {
      this.log.warn(`could not update last-seen: ${(err as Error).message}`);
    }
  }

  /** Everywhere this person is signed in, last used first. */
  async list(user: RequestUser): Promise<SessionSummary[]> {
    const sessions = await this.db.session.findMany({
      where: { userId: user.userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
    });
    return sessions.map((s) => ({
      id: s.id,
      kind: s.webTokenHash ? "web" : "app",
      ...deviceName(s.userAgent),
      signedInAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      current: s.id === user.sessionId,
    }));
  }

  /** The same 404 for someone else's session as for one that does not exist. */
  async revoke(user: RequestUser, sessionId: string, ipAddress: string | null): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await lockSession(tx, user);
      const now = new Date();
      const { count } = await tx.session.updateMany({
        where: { id: sessionId, userId: user.userId, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });
      if (count === 0) throw new NotFoundException("no such session");
      await this.forgetDevice(tx, user, sessionId);
      await this.audit.write(
        {
          eventType: "auth.session_revoked",
          subjectId: sessionId,
          actorUserId: user.userId,
          targetUserId: user.userId,
          fromState: "active",
          toState: "revoked",
          metadata: {},
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: ipAddress,
        },
        tx,
      );
    });
  }

  /**
   * Whoever signs in again on a device that was signed out from elsewhere is
   * reported as new, because the person may have ended a stranger's session. Not
   * for the device in use now, which can have older sessions.
   */
  private async forgetDevice(
    tx: Prisma.TransactionClient,
    user: RequestUser,
    sessionId: string,
  ): Promise<void> {
    const deviceOf = async (id: string) =>
      (await tx.session.findUnique({ where: { id } }))?.deviceIdHash ?? null;
    const deviceIdHash = await deviceOf(sessionId);
    if (!deviceIdHash || deviceIdHash === (await deviceOf(user.sessionId))) return;
    await tx.session.updateMany({
      where: { userId: user.userId, deviceIdHash },
      data: { deviceIdHash: null },
    });
  }
}
