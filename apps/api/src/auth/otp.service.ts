// One-time codes sent by email. Never log a code or an email address.

import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";

import { sha256 } from "@familia/crypto";
import { SIGN_IN_CODE_ALPHABET } from "@familia/domain";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { secretSetting } from "../common/environment";
import { SystemDbService } from "../common/system-db.service";

import type { Prisma } from "@prisma/client";

const CHALLENGE_TTL_SECONDS = 600; // 10 minutes
const MAX_ATTEMPTS = 5; // for each code

// Anyone can ask for more codes for someone else, so wrong guesses are also
// counted per email address. Blocking the address would let a stranger lock its
// owner out. Instead, from this many in a day, codes are too long to guess.
const MAX_SHORT_CODE_GUESSES_PER_DAY = 30;
const LONG_CODE_LENGTH = 12;
/**
 * A day, and the time in which a code can still be guessed at. The sweep deletes older
 * codes: if this gets longer, so must the time in app.delete_old_codes().
 */
export const EMAIL_GUESSES_COUNT_FOR_MS = 24 * 60 * 60_000 + CHALLENGE_TTL_SECONDS * 1000;

/** How long someone has to finish signing up once their email is confirmed. */
export const CONFIRMED_EMAIL_MS = 30 * 60_000;
const CONFIRMED = "signup_confirmed";

/** `fresh`: a signed-in person confirms that it is them. */
export type EmailCodePurpose = "signup" | "signin" | "fresh";

@Injectable()
export class OtpService implements OnModuleInit {
  private secret = "";

  constructor(
    private readonly db: SystemDbService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    // In development without one, codes work until this process restarts.
    this.secret = secretSetting(this.config, "OTP_SECRET");
  }

  /**
   * Saves a new code. The caller sends it: only its hash is kept. Nothing but the
   * email may show whether the code is a long one.
   */
  async issue(args: {
    email: string;
    purpose: EmailCodePurpose;
    ipAddress?: string | null;
  }): Promise<{ challengeId: string; code: string }> {
    const challengeId = randomUUID();
    const guessed =
      (await this.wrongGuesses(this.db, args.email)) >= MAX_SHORT_CODE_GUESSES_PER_DAY;
    const code = guessed ? longCode() : String(randomInt(0, 100_000_000)).padStart(8, "0");
    await this.db.authChallenge.create({
      data: {
        id: challengeId,
        email: args.email,
        codeHash: this.hash(challengeId, code).toString("hex"),
        purpose: args.purpose,
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_SECONDS * 1000),
        ipAddress: args.ipAddress ?? null,
      },
      select: { id: true },
    });
    return { challengeId, code };
  }

  /**
   * Saves that someone reads this mailbox, after `verify`. The token belongs in a cookie:
   * only its hash is kept.
   */
  async confirmEmail(args: { email: string; ipAddress: string | null }): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.db.authChallenge.create({
      data: {
        ...args,
        codeHash: sha256(token),
        purpose: CONFIRMED,
        expiresAt: new Date(Date.now() + CONFIRMED_EMAIL_MS),
      },
      select: { id: true },
    });
    return token;
  }

  /** The address that this token confirms, or null if it is unknown or has ended. */
  async confirmedEmail(token: string, db: Prisma.TransactionClient = this.db) {
    const found = await db.authChallenge.findFirst({
      where: { codeHash: sha256(token), purpose: CONFIRMED, expiresAt: { gt: new Date() } },
    });
    return found?.email ?? null;
  }

  /**
   * The same, and everything else for this address waits until the transaction ends. So
   * two sign-ups at the same moment make one account.
   */
  async lockConfirmedEmail(tx: Prisma.TransactionClient, token: string): Promise<string | null> {
    const email = await this.confirmedEmail(token, tx);
    if (!email) return null;
    await lockEmail(tx, email);
    // It may have been used while this waited.
    return this.confirmedEmail(token, tx);
  }

  async forgetConfirmedEmail(token: string, db: Prisma.TransactionClient = this.db) {
    await db.authChallenge.deleteMany({ where: { codeHash: sha256(token), purpose: CONFIRMED } });
  }

  /** Also what other browsers confirmed for it. Call it with the lock of lockConfirmedEmail. */
  async forgetConfirmations(tx: Prisma.TransactionClient, email: string): Promise<void> {
    await tx.authChallenge.deleteMany({ where: { email, purpose: CONFIRMED } });
  }

  /** How often sign-in was started for an address in the last hour. */
  async signinsStartedLastHour(email: string): Promise<number> {
    return this.db.authChallenge.count({
      where: { email, purpose: "signin", createdAt: { gt: new Date(Date.now() - 60 * 60_000) } },
    });
  }

  /**
   * The email address that a code was sent to, or null if the code is wrong,
   * expired, already used, for something else, or guessed at too often.
   *
   * Attempts for one email address take turns, so that guesses sent together
   * cannot all pass a limit before any of them is counted.
   */
  async verify(args: {
    challengeId: string;
    code: string;
    purpose: EmailCodePurpose;
  }): Promise<{ email: string } | null> {
    return this.db.$transaction(
      async (tx) => {
        const challenge = await tx.authChallenge.findUnique({ where: { id: args.challengeId } });
        // The other kind has no code here. See TotpService.
        if (!challenge?.email || !challenge.codeHash) return null;
        const { email, codeHash } = challenge;

        await lockEmail(tx, email);

        // Checked here but acted on last: a quicker answer would show that this
        // address has passed the limit. So a refused code is counted like any other.
        const guessed = (await this.wrongGuesses(tx, email)) >= MAX_SHORT_CODE_GUESSES_PER_DAY;
        const refused = guessed && /^\d{8}$/.test(args.code);

        const usable = {
          id: args.challengeId,
          purpose: args.purpose,
          consumedAt: null,
          expiresAt: { gt: new Date() },
        };
        // Counted before comparing.
        const attempt = await tx.authChallenge.updateMany({
          where: { ...usable, attempts: { lt: MAX_ATTEMPTS } },
          data: { attempts: { increment: 1 } },
        });
        if (attempt.count !== 1) return null;

        const expected = Buffer.from(codeHash, "hex");
        const matches = timingSafeEqual(expected, this.hash(args.challengeId, args.code));
        if (!matches || refused) return null;

        const claim = await tx.authChallenge.updateMany({
          where: usable,
          data: { consumedAt: new Date() },
        });
        return claim.count === 1 ? { email } : null;
      },
      // How long to wait for a free connection, as in UserDbService.
      { maxWait: 10_000 },
    );
  }

  /**
   * Wrong guesses for an address in the last day, for all its codes, whether or
   * not it has an account. An attempt that used the code was not a wrong one.
   */
  private async wrongGuesses(db: Prisma.TransactionClient, email: string): Promise<number> {
    const since = new Date(Date.now() - EMAIL_GUESSES_COUNT_FOR_MS);
    const where = { email, createdAt: { gt: since } };
    const { _sum } = await db.authChallenge.aggregate({ where, _sum: { attempts: true } });
    const used = await db.authChallenge.count({ where: { ...where, consumedAt: { not: null } } });
    return (_sum.attempts ?? 0) - used;
  }

  // Keyed, because a plain hash of eight digits is reversed by trying them all.
  // The ID makes the same code hash differently each time.
  private hash(challengeId: string, code: string): Buffer {
    return createHmac("sha256", this.secret).update(`${challengeId}:${code}`).digest();
  }
}

/** Held until the transaction ends. Read nothing that decides before it. */
async function lockEmail(tx: Prisma.TransactionClient, email: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 0))`;
}

function longCode(): string {
  const pick = () => SIGN_IN_CODE_ALPHABET.charAt(randomInt(SIGN_IN_CODE_ALPHABET.length));
  return Array.from({ length: LONG_CODE_LENGTH }, pick).join("");
}
