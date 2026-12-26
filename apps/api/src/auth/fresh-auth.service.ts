// Whether the person proved in the last few minutes who they are. A session lasts
// for weeks, so by itself it does not show that its owner is the one using it.

import { POLICY_VERSION } from "@familia/consent-engine";
import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { SystemDbService } from "../common/system-db.service";
import { EmailService } from "../email/email.service";

import { OtpService } from "./otp.service";
import { lockSession } from "./person-lock";
import { type SecondStepMethod, TotpService } from "./totp.service";

import type { RequestUser } from "./auth.types";
import type { FreshAuthDto } from "./dto";
import type { Prisma } from "@prisma/client";

const FRESH_MS = 5 * 60_000;

/** Tells the client how to ask. With the second step on, an email is not enough. */
class FreshAuthRequired extends ForbiddenException {
  constructor(secondStepOn: boolean) {
    super({ error: "fresh_auth_required", methods: [secondStepOn ? "totp" : "email"] });
  }
}

@Injectable()
export class FreshAuthService {
  constructor(
    private readonly db: SystemDbService,
    private readonly otp: OtpService,
    private readonly totp: TotpService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
  ) {}

  /** Throws unless this session's person signed in or confirmed in time. */
  async require(me: RequestUser): Promise<void> {
    const session = await this.db.session.findUnique({ where: { id: me.sessionId } });
    const age = Date.now() - (session?.freshAuthAt?.getTime() ?? 0);
    if (age > FRESH_MS) throw new FreshAuthRequired(await this.totp.isOn(this.db, me.userId));
  }

  /** Emails a code. Refused with the second step on, which needs more than that. */
  async start(me: RequestUser, ipAddress: string | null): Promise<{ challengeId: string }> {
    if (!me.email || (await this.totp.isOn(this.db, me.userId))) throw new FreshAuthRequired(true);
    const { challengeId, code } = await this.otp.issue({
      email: me.email,
      purpose: "fresh",
      ipAddress,
    });
    await this.email.sendOtp({ to: me.email, code, purpose: "fresh" });
    return { challengeId };
  }

  /**
   * A wrong code is a 400, not a 401: the person is still signed in, and clients
   * take a 401 to mean that they are not.
   */
  async confirm(me: RequestUser, dto: FreshAuthDto, ipAddress: string | null): Promise<void> {
    if (dto.method === "email") {
      const verified = await this.otp.verify({ ...dto, purpose: "fresh" });
      if (!verified || verified.email !== me.email) {
        throw new BadRequestException({ error: "wrong_code" });
      }
    }
    const result = await this.db.$transaction(async (tx) => {
      await lockSession(tx, me);
      const secondStepOn = await this.totp.isOn(tx, me.userId);
      if (secondStepOn !== (dto.method === "totp")) throw new FreshAuthRequired(secondStepOn);
      if (dto.method === "totp") {
        // Returned, not thrown, so that the attempt stays counted.
        const checked = await this.totp.check(tx, { userId: me.userId, code: dto.code, ipAddress });
        if ("error" in checked) return checked;
        return this.markFresh(tx, me, checked.method, ipAddress);
      }
      return this.markFresh(tx, me, "email", ipAddress);
    });
    if (result) {
      if (result.limitReached) this.totp.reportGuesses(me.email);
      throw new BadRequestException({ error: result.error });
    }
  }

  private async markFresh(
    tx: Prisma.TransactionClient,
    me: RequestUser,
    method: SecondStepMethod | "email",
    clientIp: string | null,
  ): Promise<null> {
    await tx.session.update({ where: { id: me.sessionId }, data: { freshAuthAt: new Date() } });
    await this.audit.write(
      {
        eventType: "auth.identity_confirmed",
        subjectId: me.sessionId,
        actorUserId: me.userId,
        targetUserId: me.userId,
        fromState: null,
        toState: null,
        metadata: { method },
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp,
      },
      tx,
    );
    return null;
  }
}
