// One-time codes for sign-up and sign-in. Never log a code or an email address.

import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";

import { SIGN_IN_CODE_ALPHABET } from "@familia/domain";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { mustBeSafe } from "../common/environment";
import { SystemDbService } from "../common/system-db.service";

import type { Prisma } from "@prisma/client";

const CHALLENGE_TTL_SECONDS = 600; // 10 minutes
const MAX_ATTEMPTS = 5; // for each code

// Anyone can ask for more codes for someone else, so wrong guesses are also
// counted per email address. Blocking the address would let a stranger lock its
// owner out. Instead, from this many in a day, codes are too long to guess.
const MAX_SHORT_CODE_GUESSES_PER_DAY = 30;
const LONG_CODE_LENGTH = 12;

const MIN_SECRET_LENGTH = 32;

type Purpose = "signup" | "signin";

@Injectable()
export class OtpService implements OnModuleInit {
  private secret = "";

  constructor(
    private readonly db: SystemDbService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    const secret = this.config.get<string>("OTP_SECRET", "");
    if (mustBeSafe(this.config) && secret.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `Refusing to start: OTP_SECRET must have at least ${MIN_SECRET_LENGTH} characters`,
      );
    }
    // In development without one, codes work until this process restarts.
    this.secret = secret || randomBytes(32).toString("hex");
  }

  /**
   * Saves a new code. The caller sends it: only its hash is kept. Nothing but the
   * email may show whether the code is a long one.
   */
  async issue(args: {
    email: string;
    purpose: Purpose;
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
    purpose: Purpose;
  }): Promise<{ email: string } | null> {
    return this.db.$transaction(
      async (tx) => {
        const challenge = await tx.authChallenge.findUnique({ where: { id: args.challengeId } });
        if (!challenge?.email) return null;
        const { email, codeHash } = challenge;

        // Held until the transaction ends. Read nothing that decides before it.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 0))`;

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
    // A code can be guessed at until it expires, so look back that much further.
    const since = new Date(Date.now() - 24 * 60 * 60_000 - CHALLENGE_TTL_SECONDS * 1000);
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

function longCode(): string {
  const pick = () => SIGN_IN_CODE_ALPHABET.charAt(randomInt(SIGN_IN_CODE_ALPHABET.length));
  return Array.from({ length: LONG_CODE_LENGTH }, pick).join("");
}
