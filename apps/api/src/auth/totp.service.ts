// The optional second sign-in step: an authenticator app, with recovery codes.
// Never log or return a secret or a code, except once, to the person who sets it up.

import { createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";

import { POLICY_VERSION } from "@familia/consent-engine";
import { APP_NAME } from "@familia/copy";
import { decryptField, encryptField, sha256 } from "@familia/crypto";
import {
  type AuditEventType,
  RECOVERY_CODE_LENGTH,
  type SecondStepCode,
  secondStepCodeKind,
  SIGN_IN_CODE_ALPHABET,
} from "@familia/domain";
import { BadRequestException, ConflictException, Injectable, Logger } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { SystemDbService } from "../common/system-db.service";
import { type SecondStepChange, EmailService } from "../email/email.service";

import { lockPerson, lockSession } from "./person-lock";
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
/** The sweep deletes older ones: if this gets longer, so must app.delete_old_codes(). */
export const APP_GUESSES_COUNT_FOR_MS = 7 * 24 * 60 * MINUTE;

const RECOVERY_CODES = 10;

const LONG_AGO = new Date(0);

const UNDO_TOKEN_BYTES = 32;
const UNDO_TTL_MS = 7 * 24 * 60 * MINUTE;

export type SecondStepMethod = "authenticator" | "recovery_code";
/** `sign_in_again`: this sign-in is over, whatever the reason. */
export type SecondStepError = "wrong_code" | "two_codes_needed" | "sign_in_again";
/** `limitReached`: the caller then calls `reportGuesses`, once this is committed. */
export type SecondStepResult =
  | { method: SecondStepMethod }
  | { error: SecondStepError; limitReached?: boolean };

export type SecondStepStatus = {
  on: boolean;
  turnedOnAt: Date | null;
  recoveryCodesLeft: number;
  /** `setupId` or `setId` of the codes that work, so a page can tell if its own do. */
  codeSetId: string | null;
};

export type SecondStepSetup = {
  setupId: string;
  secret: string;
  uri: string;
  recoveryCodes: string[];
};

type Tx = Prisma.TransactionClient;

@Injectable()
export class TotpService {
  private readonly log = new Logger("TotpService");

  constructor(
    private readonly db: SystemDbService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
  ) {}

  async status(userId: string): Promise<SecondStepStatus> {
    const credential = await this.active(this.db, userId);
    const setId = credential?.codeSetId ?? null;
    return {
      on: credential !== null,
      turnedOnAt: credential?.confirmedAt ?? null,
      recoveryCodesLeft: setId
        ? await this.db.recoveryCode.count({ where: { userId, setId, usedAt: null } })
        : 0,
      codeSetId: setId,
    };
  }

  async isOn(tx: Tx, userId: string): Promise<boolean> {
    return (await this.active(tx, userId)) !== null;
  }

  // ─── Turning on and off ─────────────────────────────────────────────────

  /**
   * Makes a new secret and its recovery codes, which do nothing until a code from
   * the app is confirmed. That comes last, so the step is never on before the
   * person has seen the codes, even if an answer gets lost.
   *
   * `setupId` proves in that request that the person did this one, and so passed
   * its fresh check.
   */
  async setup(me: RequestUser): Promise<SecondStepSetup> {
    const secret = randomBytes(TOTP_SECRET_BYTES);
    const made = await this.db.$transaction(async (tx) => {
      await lockSession(tx, me);
      if (await this.isOn(tx, me.userId)) throw new ConflictException({ error: "second_step_on" });

      const secretEnc = encryptField(secret.toString("base64"), contextFor(me.userId));
      const credential = await tx.totpCredential.upsert({
        where: { userId: me.userId },
        create: { userId: me.userId, secretEnc },
        update: { secretEnc },
      });
      // The secrets of earlier setups are gone, so end them.
      await tx.authChallenge.updateMany({
        where: { userId: me.userId, purpose: "totp_setup", consumedAt: null },
        data: { consumedAt: new Date() },
      });
      const { id } = await tx.authChallenge.create({
        data: { userId: me.userId, purpose: "totp_setup", expiresAt: after(SETUP_TTL_MS) },
      });
      await tx.recoveryCode.deleteMany({ where: { userId: me.userId } });
      return { setupId: id, recoveryCodes: await this.addRecoveryCodes(tx, credential, id) };
    });
    const text = base32(secret);
    const uri = totpUri({ secret: text, issuer: APP_NAME, account: me.email ?? "" });
    return { ...made, secret: text, uri };
  }

  /** Turns the second step on, and signs out everywhere else. */
  async confirm(
    me: RequestUser,
    dto: { setupId: string; code: SecondStepCode },
    ipAddress: string | null,
  ): Promise<void> {
    const undoToken = randomBytes(UNDO_TOKEN_BYTES).toString("base64url");
    const error = await this.db.$transaction(async (tx) => {
      await lockSession(tx, me);
      const where = { id: dto.setupId, userId: me.userId, purpose: "totp_setup" };
      const attempts = await this.countAttempt(tx, where);
      const credential = await tx.totpCredential.findUnique({ where: { userId: me.userId } });
      // Returned, not thrown, so that the attempt stays counted.
      if (attempts === null || !credential || credential.confirmedAt) {
        return "setup_ended";
      }

      const step =
        secondStepCodeKind(dto.code) === "recovery"
          ? null
          : matchingStep(this.secretOf(credential), dto.code, null);
      if (step === null) return attempts < MAX_ATTEMPTS ? "wrong_code" : "setup_ended";

      const now = new Date();
      await tx.authChallenge.update({ where: { id: dto.setupId }, data: { consumedAt: now } });
      await tx.totpCredential.update({
        where: { userId: me.userId },
        data: {
          confirmedAt: now,
          lastUsedStep: step,
          codeSetId: dto.setupId,
          undoTokenHash: sha256(undoToken),
          undoExpiresAt: after(UNDO_TTL_MS),
        },
      });
      const sessionsEnded = await this.endSessions(tx, me.userId, me.sessionId);
      await tx.session.update({ where: { id: me.sessionId }, data: { freshAuthAt: now } });
      await this.record(tx, me.userId, ipAddress, "security.mfa_changed", {
        states: ["off", "on"],
        metadata: { sessionsEnded },
      });
      return null;
    });
    if (error) throw new BadRequestException({ error });
    if (me.email) void this.email.notifySecondStepOn({ to: me.email, undoToken });
  }

  /**
   * Turns the second step off for someone who did not turn it on: a thief with the
   * emailed code did, and so locked them out. Every session ends, the thief's too.
   */
  async undo(token: string, ipAddress: string | null): Promise<void> {
    const where = {
      undoTokenHash: sha256(token),
      undoExpiresAt: { gt: new Date() },
      confirmedAt: { not: null },
    };
    const found = await this.db.totpCredential.findFirst({
      where,
      include: { user: { select: { email: true } } },
    });
    const undone =
      found &&
      (await this.db.$transaction(async (tx) => {
        const { userId } = found;
        await lockPerson(tx, userId);
        const { count } = await tx.totpCredential.deleteMany({ where });
        if (count === 0) return false; // turned off, or undone, while this waited
        await tx.recoveryCode.deleteMany({ where: { userId } });
        const sessionsEnded = await this.endSessions(tx, userId, null);
        // Also codes that were emailed already: the thief may have one. Not the
        // time now, which has yet to come on a server whose clock is behind.
        await tx.authChallenge.updateMany({
          where: {
            OR: [{ userId }, { email: found.user.email, purpose: { in: ["signin", "fresh"] } }],
          },
          data: { expiresAt: LONG_AGO },
        });
        await this.record(tx, userId, ipAddress, "security.mfa_changed", {
          states: ["on", "off"],
          metadata: { via: "undo_link", sessionsEnded },
        });
        return true;
      }));
    // One answer for every link that does not work.
    if (!undone) throw new BadRequestException({ error: "link_ended" });
    this.notify(found.user.email, "undone");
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
    if (changed) this.notify(me.email, "off");
  }

  /**
   * Makes new codes. The old ones go on working until the person has saved these
   * and `useRecoveryCodes` switches over. The caller has checked who is asking.
   */
  async newRecoveryCodes(me: RequestUser): Promise<{ setId: string; recoveryCodes: string[] }> {
    return this.db.$transaction(async (tx) => {
      await lockSession(tx, me);
      const credential = await this.active(tx, me.userId);
      if (!credential) throw new ConflictException({ error: "second_step_off" });
      const setId = randomUUID();
      await this.deleteOtherCodes(tx, me.userId, credential.codeSetId);
      return { setId, recoveryCodes: await this.addRecoveryCodes(tx, credential, setId) };
    });
  }

  /** Does nothing if these codes are in use already, so it can be asked again. */
  async useRecoveryCodes(me: RequestUser, setId: string, ipAddress: string | null): Promise<void> {
    const changed = await this.db.$transaction(async (tx) => {
      await lockSession(tx, me);
      const { userId } = me;
      const credential = await this.active(tx, userId);
      if (credential?.codeSetId === setId) return false;
      const ready = await tx.recoveryCode.count({
        where: { userId, setId, createdAt: { gt: after(-SETUP_TTL_MS) } },
      });
      if (!credential || ready === 0) throw new BadRequestException({ error: "codes_ended" });
      await tx.totpCredential.update({ where: { userId }, data: { codeSetId: setId } });
      await this.deleteOtherCodes(tx, userId, setId);
      await this.record(tx, userId, ipAddress, "security.recovery_codes_replaced");
      return true;
    });
    if (changed) this.notify(me.email, "codes");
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
    if (!matches) {
      // Each wrong code adds one, so this is true once.
      const limitReached = (await this.wrongGuesses(tx, userId)) === MAX_SINGLE_CODE_GUESSES;
      if (limitReached)
        await this.record(tx, userId, args.ipAddress, "security.second_step_guessed");
      const error = attempt.attempts < MAX_ATTEMPTS ? "wrong_code" : "sign_in_again";
      return { error, limitReached };
    }

    await tx.authChallenge.update({ where: { id: attempt.id }, data: { consumedAt: new Date() } });
    return { method: kind === "recovery" ? "recovery_code" : "authenticator" };
  }

  private async useAppCode(tx: Tx, credential: TotpCredential, code: string): Promise<boolean> {
    const step = matchingStep(this.secretOf(credential), code, credential.lastUsedStep);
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
    const { userId, codeSetId } = credential;
    if (codeSetId === null) return false;
    const unused = { userId, setId: codeSetId, usedAt: null };
    const { count } = await tx.recoveryCode.updateMany({
      where: { ...unused, codeHash: this.recoveryCodeHash(credential, code) },
      data: { usedAt: new Date() },
    });
    if (count !== 1) return false;
    const left = await tx.recoveryCode.count({ where: unused });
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
      createdAt: { gt: after(-APP_GUESSES_COUNT_FOR_MS) },
    };
    const { _sum } = await tx.authChallenge.aggregate({ where, _sum: { attempts: true } });
    const used = await tx.authChallenge.count({ where: { ...where, consumedAt: { not: null } } });
    return (_sum.attempts ?? 0) - used;
  }

  /** Tells the owner that someone got past the first step, or into a session. */
  reportGuesses(email: string | null): void {
    this.notify(email, "guessed");
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private async active(tx: Tx, userId: string): Promise<TotpCredential | null> {
    return tx.totpCredential.findFirst({ where: { userId, confirmedAt: { not: null } } });
  }

  private async addRecoveryCodes(
    tx: Tx,
    credential: TotpCredential,
    setId: string,
  ): Promise<string[]> {
    const { userId } = credential;
    const codes = Array.from({ length: RECOVERY_CODES }, newRecoveryCode);
    const createdAt = new Date();
    await tx.recoveryCode.createMany({
      data: codes.map((code) => ({
        userId,
        setId,
        createdAt,
        codeHash: this.recoveryCodeHash(credential, code),
      })),
    });
    // In groups of four, which are easier to copy.
    return codes.map((code) => (code.match(/.{4}/g) ?? []).join("-"));
  }

  private async deleteOtherCodes(tx: Tx, userId: string, setId: string | null): Promise<void> {
    await tx.recoveryCode.deleteMany({ where: { userId, NOT: { setId: setId ?? "" } } });
  }

  /**
   * Ends the person's sessions, except `keep`, and forgets their devices, so that
   * whoever signs in there again is reported. Returns how many ended.
   */
  private async endSessions(tx: Tx, userId: string, keep: string | null): Promise<number> {
    const now = new Date();
    const kept = keep && (await tx.session.findUnique({ where: { id: keep } }));
    const others = { userId, ...(keep && { id: { not: keep } }) };
    const { count } = await tx.session.updateMany({
      where: { ...others, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
    // Those that are over by this server's clock may not be by another's, and a
    // phone's access token can outlast its session.
    await tx.session.updateMany({
      where: { ...others, revokedAt: null },
      data: { revokedAt: now },
    });
    // Not the device in use, which can have older sessions.
    const device = (kept || null)?.deviceIdHash ?? "";
    await tx.session.updateMany({
      where: { ...others, NOT: { deviceIdHash: device } },
      data: { deviceIdHash: null },
    });
    return count;
  }

  private secretOf(credential: TotpCredential): Buffer {
    let text: string;
    try {
      text = decryptField(credential.secretEnc, contextFor(credential.userId));
    } catch (err) {
      // Fixed text: the error could hold part of the value.
      this.log.error("could not decrypt the secret of an authenticator app: check FIELD_KEYS");
      throw err;
    }
    return Buffer.from(text, "base64");
  }

  // Keyed with the person's own secret, which the database holds only encrypted, so
  // that a copy of the database is not enough to test a code.
  private recoveryCodeHash(credential: TotpCredential, code: string): string {
    return createHmac("sha256", this.secretOf(credential)).update(`recovery:${code}`).digest("hex");
  }

  private async record(
    tx: Tx,
    userId: string,
    clientIp: string | null,
    eventType: AuditEventType,
    more: { states?: [string, string]; metadata?: Record<string, number | string> } = {},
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
  private notify(to: string | null, change: SecondStepChange): void {
    if (to) void this.email.notifySecondStep({ to, change });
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

function newRecoveryCode(): string {
  const pick = () => SIGN_IN_CODE_ALPHABET.charAt(randomInt(SIGN_IN_CODE_ALPHABET.length));
  return Array.from({ length: RECOVERY_CODE_LENGTH }, pick).join("");
}
