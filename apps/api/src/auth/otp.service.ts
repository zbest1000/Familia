// One-time codes for sign-up and sign-in. Never log a code or an email address.

import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";

import { Injectable, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { SystemDbService } from "../common/system-db.service";

const CHALLENGE_TTL_SECONDS = 600; // 10 minutes
const MAX_ATTEMPTS = 5;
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
    if (this.config.get<string>("NODE_ENV") === "production" && secret.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `Refusing to start: OTP_SECRET must have at least ${MIN_SECRET_LENGTH} characters in production`,
      );
    }
    // Without one, codes work until this process restarts.
    this.secret = secret || randomBytes(32).toString("hex");
  }

  /** Saves a new code. The caller sends it: only its hash is kept. */
  async issue(args: {
    email: string;
    purpose: Purpose;
    ipAddress?: string | null;
  }): Promise<{ challengeId: string; code: string }> {
    const challengeId = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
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
   * How often sign-in was started for an address in the last hour. Ignores upper
   * and lower case, because mail for both reaches the same person.
   */
  async signinsStartedLastHour(email: string): Promise<number> {
    const [row] = await this.db.$queryRaw<{ count: bigint }[]>`
      SELECT count(*) FROM "AuthChallenge"
      WHERE "createdAt" > (now() AT TIME ZONE 'UTC') - interval '1 hour'
        AND purpose = 'signin' AND lower(email) = lower(${email})`;
    return Number(row?.count ?? 0);
  }

  /**
   * The email address that a code was sent to, or null if the code is wrong,
   * expired, already used, for something else, or guessed at too often.
   *
   * Requests for one code may arrive together, so each step is a single
   * conditional update, and the row count says whether this request won.
   */
  async verify(args: {
    challengeId: string;
    code: string;
    purpose: Purpose;
  }): Promise<{ email: string } | null> {
    const usable = {
      id: args.challengeId,
      purpose: args.purpose,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    };

    // Counted before comparing, so that parallel guesses cannot exceed the limit.
    const attempt = await this.db.authChallenge.updateMany({
      where: { ...usable, attempts: { lt: MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (attempt.count !== 1) return null;

    const challenge = await this.db.authChallenge.findUnique({ where: { id: args.challengeId } });
    if (!challenge?.email) return null;
    const expected = Buffer.from(challenge.codeHash, "hex");
    if (!timingSafeEqual(expected, this.hash(args.challengeId, args.code))) return null;

    const claim = await this.db.authChallenge.updateMany({
      where: usable,
      data: { consumedAt: new Date() },
    });
    return claim.count === 1 ? { email: challenge.email } : null;
  }

  // Keyed, because a plain hash of six digits is reversed by trying them all.
  // The ID makes the same code hash differently each time.
  private hash(challengeId: string, code: string): Buffer {
    return createHmac("sha256", this.secret).update(`${challengeId}:${code}`).digest();
  }
}
