// The optional second sign-in step: an authenticator app, with recovery codes.
// Never log or return a secret or a code, except once, to the person who sets it up.

import { createHmac, randomBytes, randomInt } from "node:crypto";

import { POLICY_VERSION } from "@familia/consent-engine";
import { t } from "@familia/copy";
import { decryptField, encryptField } from "@familia/crypto";
import {
  type AuditEventType,
  RECOVERY_CODE_LENGTH,
  type SecondStepCode,
  secondStepCodeKind,
  SIGN_IN_CODE_ALPHABET,
} from "@familia/domain";
import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { SystemDbService } from "../common/system-db.service";
import { type SecondStepChange, EmailService } from "../email/email.service";

import { lockSession } from "./person-lock";
import { base32, matchingStep, TOTP_SECRET_BYTES, totpUri } from "./totp";

import type { RequestUser } from "./auth.types";
import type { Prisma, TotpCredential } from "@prisma/client";

const MINUTE = 60_000;
const SIGN_IN_TTL_MS = 10 * MINUTE;
const SETUP_TTL_MS = 30 * MINUTE;
const MAX_ATTEMPTS = 5; // for each sign-in or setup

// Someone who can read a person's email can start any number of sign-ins, so wrong
// codes are also counted per person. Blocking the person would let them lock the
// owner out. Instead, from this many in a week, one code is no longer looked at:
// it takes two in a row from the app, which cannot be guessed.
const MAX_SINGLE_CODE_GUESSES = 10;
const GUESSES_COUNT_FOR_MS = 7 * 24 * 60 * MINUTE;

const RECOVERY_CODES = 10;

export type SecondStepMethod = "authenticator" | "recovery_code";
/** `sign_in_again`: this sign-in is over, whatever the reason. */
export type SecondStepError = "wrong_code" | "two_codes_needed" | "sign_in_again";
export type SecondStepResult = { method: SecondStepMethod } | { error: SecondStepError };

export type SecondStepStatus = {
  on: boolean;
  turnedOnAt: Date | null;
  recoveryCodesLeft: number;
};

type Tx = Prisma.TransactionClient;

@Injectable()
export class TotpService {
  constructor(
    private readonly db: SystemDbService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
  ) {}

  async status(userId: string): Promise<SecondStepStatus> {
    const credential = await this.active(this.db, userId);
    const left = { userId, usedAt: null };
    return {
      on: credential !== null,
      turnedOnAt: credential?.confirmedAt ?? null,
      recoveryCodesLeft: credential ? await this.db.recoveryCode.count({ where: left }) : 0,
    };
  }

  async isOn(tx: Tx, userId: string): Promise<boolean> {
    return (await this.active(tx, userId)) !== null;
  }

  // ─── Turning on and off ─────────────────────────────────────────────────

  /**
   * Makes a new secret, which does nothing until a code from it is confirmed.
   * `setupId` proves in that request that the person did this one, and so passed
   * its fresh check.
   */
  async setup(me: RequestUser): Promise<{ setupId: string; secret: string; uri: string }> {
    const secret = randomBytes(TOTP_SECRET_BYTES);
    const setupId = await this.db.$transaction(async (tx) => {
      await lockSession(tx, me);
      if (await this.isOn(tx, me.userId)) throw new ConflictException({ error: "second_step_on" });

      const secretEnc = encryptField(secret.toString("base64"), contextFor(me.userId));
      await tx.totpCredential.upsert({
        where: { userId: me.userId },
        create: { userId: me.userId, secretEnc },
        update: { secretEnc, lastUsedStep: null },
      });
      // The secrets of earlier setups are gone, so end them.
      await tx.authChallenge.updateMany({
        where: { userId: me.userId, purpose: "totp_setup", consumedAt: null },
        data: { consumedAt: new Date() },
      });
      const { id } = await tx.authChallenge.create({
        data: { userId: me.userId, purpose: "totp_setup", expiresAt: after(SETUP_TTL_MS) },
      });
      return id;
    });
    const text = base32(secret);
    const uri = totpUri({ secret: text, issuer: t("en", "app.name"), account: me.email ?? "" });
    return { setupId, secret: text, uri };
  }

  /** Turns the second step on, and signs out everywhere else. */
  async confirm(
    me: RequestUser,
    dto: { setupId: string; code: SecondStepCode },
    ipAddress: string | null,
  ): Promise<{ recoveryCodes: string[] }> {
    const result = await this.db.$transaction(async (tx) => {
      await lockSession(tx, me);
      const where = { id: dto.setupId, userId: me.userId, purpose: "totp_setup" };
      const attempts = await this.countAttempt(tx, where);
      const credential = await tx.totpCredential.findUnique({ where: { userId: me.userId } });
      // Returned, not thrown, so that the attempt stays counted.
      if (attempts === null || !credential || credential.confirmedAt) {
        return { error: "setup_ended" };
      }

      const step =
        secondStepCodeKind(dto.code) === "recovery"
          ? null
          : matchingStep(secretOf(credential), dto.code, null);
      if (step === null) return { error: attempts < MAX_ATTEMPTS ? "wrong_code" : "setup_ended" };

      const now = new Date();
      await tx.authChallenge.update({ where: { id: dto.setupId }, data: { consumedAt: now } });
      const confirmed = await tx.totpCredential.update({
        where: { userId: me.userId },
        data: { confirmedAt: now, lastUsedStep: step },
      });
      const recoveryCodes = await this.replaceRecoveryCodes(tx, confirmed);
      const { count: sessionsEnded } = await tx.session.updateMany({
        where: {
          userId: me.userId,
          id: { not: me.sessionId },
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: { revokedAt: now },
      });
      await tx.session.update({ where: { id: me.sessionId }, data: { freshAuthAt: now } });
      await this.record(tx, me.userId, ipAddress, "security.mfa_changed", {
        states: ["off", "on"],
        metadata: { sessionsEnded },
      });
      return { recoveryCodes };
    });
    if ("error" in result) throw new BadRequestException(result);
    this.notify(me, "on");
    return result;
  }

  /** Does nothing if it is off already. The caller has checked who is asking. */
  async turnOff(me: RequestUser, ipAddress: string | null): Promise<void> {
    const changed = await this.db.$transaction(async (tx) => {
      await lockSession(tx, me);
      const { count } = await tx.totpCredential.deleteMany({
        where: { userId: me.userId, confirmedAt: { not: null } },
      });
      if (count === 0) return false;
      await tx.recoveryCode.deleteMany({ where: { userId: me.userId } });
      await this.record(tx, me.userId, ipAddress, "security.mfa_changed", {
        states: ["on", "off"],
      });
      return true;
    });
    if (changed) this.notify(me, "off");
  }

  /** The old codes stop working. The caller has checked who is asking. */
  async newRecoveryCodes(
    me: RequestUser,
    ipAddress: string | null,
  ): Promise<{ recoveryCodes: string[] }> {
    const recoveryCodes = await this.db.$transaction(async (tx) => {
      await lockSession(tx, me);
      const credential = await this.active(tx, me.userId);
      if (!credential) throw new ConflictException({ error: "second_step_off" });
      await this.record(tx, me.userId, ipAddress, "security.recovery_codes_replaced");
      return this.replaceRecoveryCodes(tx, credential);
    });
    this.notify(me, "codes");
    return { recoveryCodes };
  }

  // ─── Checking a code ────────────────────────────────────────────────────

  /** Starts the second step of a sign-in. Its ID is all that the client gets. */
  async startSignIn(tx: Tx, userId: string, ipAddress: string | null): Promise<string> {
    const { id } = await tx.authChallenge.create({
      data: { userId, purpose: "second_step", expiresAt: after(SIGN_IN_TTL_MS), ipAddress },
    });
    return id;
  }

  /**
   * Checks a code and uses it up: for the sign-in `challengeId`, or, without one,
   * for a person who is signed in and confirms that it is them.
   *
   * The caller holds the person's lock, and must commit when this returns an error,
   * because that is what counts the attempt.
   */
  async check(
    tx: Tx,
    args: { userId: string; challengeId?: string; code: SecondStepCode; ipAddress: string | null },
  ): Promise<SecondStepResult> {
    const { userId, challengeId, code } = args;
    const credential = await this.active(tx, userId);
    if (!credential) return { error: "sign_in_again" };

    const signIn = { id: challengeId ?? "", userId, purpose: "second_step" };
    if (challengeId && !(await tx.authChallenge.count({ where: usable(signIn) }))) {
      return { error: "sign_in_again" };
    }
    // Before looking at the code: the answer must not depend on whether it is right.
    const kind = secondStepCodeKind(code);
    if (
      kind === "authenticator" &&
      (await this.wrongGuesses(tx, userId)) >= MAX_SINGLE_CODE_GUESSES
    )
      return { error: "two_codes_needed" };

    const attempt = challengeId
      ? { id: challengeId, attempts: (await this.countAttempt(tx, signIn)) ?? MAX_ATTEMPTS }
      : await tx.authChallenge.create({
          data: {
            userId,
            purpose: "fresh_totp",
            attempts: 1,
            expiresAt: new Date(),
            ipAddress: args.ipAddress,
          },
        });

    const matches =
      kind === "recovery"
        ? await this.useRecoveryCode(tx, credential, code, args.ipAddress)
        : await this.useAppCode(tx, credential, code);
    if (!matches)
      return { error: attempt.attempts < MAX_ATTEMPTS ? "wrong_code" : "sign_in_again" };

    await tx.authChallenge.update({ where: { id: attempt.id }, data: { consumedAt: new Date() } });
    return { method: kind === "recovery" ? "recovery_code" : "authenticator" };
  }

  private async useAppCode(tx: Tx, credential: TotpCredential, code: string): Promise<boolean> {
    const step = matchingStep(secretOf(credential), code, credential.lastUsedStep);
    if (step === null) return false;
    await tx.totpCredential.update({
      where: { id: credential.id },
      data: { lastUsedStep: step },
    });
    return true;
  }

  private async useRecoveryCode(
    tx: Tx,
    credential: TotpCredential,
    code: string,
    ipAddress: string | null,
  ): Promise<boolean> {
    const { userId } = credential;
    const { count } = await tx.recoveryCode.updateMany({
      where: { userId, codeHash: recoveryCodeHash(credential, code), usedAt: null },
      data: { usedAt: new Date() },
    });
    if (count !== 1) return false;
    const left = await tx.recoveryCode.count({ where: { userId, usedAt: null } });
    await this.record(tx, userId, ipAddress, "security.recovery_code_used", { metadata: { left } });
    return true;
  }

  /** The number of attempts so far with this one, or null if it is over. */
  private async countAttempt(
    tx: Tx,
    where: { id: string; userId: string; purpose: string },
  ): Promise<number | null> {
    const { count } = await tx.authChallenge.updateMany({
      where: usable(where),
      data: { attempts: { increment: 1 } },
    });
    if (count !== 1) return null;
    return (await tx.authChallenge.findUniqueOrThrow({ where: { id: where.id } })).attempts;
  }

  /** An attempt that was right is not a guess. */
  private async wrongGuesses(tx: Tx, userId: string): Promise<number> {
    const where = {
      userId,
      purpose: { in: ["second_step", "fresh_totp"] },
      createdAt: { gt: after(-GUESSES_COUNT_FOR_MS) },
    };
    const { _sum } = await tx.authChallenge.aggregate({ where, _sum: { attempts: true } });
    const used = await tx.authChallenge.count({ where: { ...where, consumedAt: { not: null } } });
    return (_sum.attempts ?? 0) - used;
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private async active(tx: Tx, userId: string): Promise<TotpCredential | null> {
    return tx.totpCredential.findFirst({ where: { userId, confirmedAt: { not: null } } });
  }

  private async replaceRecoveryCodes(tx: Tx, credential: TotpCredential): Promise<string[]> {
    const { userId } = credential;
    const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.recoveryCode.createMany({
      data: codes.map((code) => ({ userId, codeHash: recoveryCodeHash(credential, code) })),
    });
    // In groups of four, which are easier to copy.
    return codes.map((code) => (code.match(/.{4}/g) ?? []).join("-"));
  }

  private async record(
    tx: Tx,
    userId: string,
    clientIp: string | null,
    eventType: AuditEventType,
    more: { states?: [string, string]; metadata?: Record<string, number> } = {},
  ): Promise<void> {
    await this.audit.write(
      {
        eventType,
        subjectId: userId,
        actorUserId: userId,
        targetUserId: userId,
        fromState: more.states?.[0] ?? null,
        toState: more.states?.[1] ?? null,
        metadata: more.metadata ?? {},
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp,
      },
      tx,
    );
  }

  /** Not awaited: the change is made, whether or not the email can be sent. */
  private notify(me: RequestUser, change: SecondStepChange): void {
    if (me.email) void this.email.notifySecondStep({ to: me.email, change });
  }
}

const after = (ms: number) => new Date(Date.now() + ms);

const usable = (where: { id: string; userId: string; purpose: string }) => ({
  ...where,
  consumedAt: null,
  expiresAt: { gt: new Date() },
  attempts: { lt: MAX_ATTEMPTS },
});

const contextFor = (userId: string) => `TotpCredential.secretEnc:${userId}`;

const secretOf = (credential: TotpCredential) =>
  Buffer.from(decryptField(credential.secretEnc, contextFor(credential.userId)), "base64");

function newRecoveryCode(): string {
  const pick = () => SIGN_IN_CODE_ALPHABET.charAt(randomInt(SIGN_IN_CODE_ALPHABET.length));
  return Array.from({ length: RECOVERY_CODE_LENGTH }, pick).join("");
}

// Keyed with the person's own secret, which the database holds only encrypted, so
// that a copy of the database is not enough to test a code.
const recoveryCodeHash = (credential: TotpCredential, code: string) =>
  createHmac("sha256", secretOf(credential)).update(`recovery:${code}`).digest("hex");
