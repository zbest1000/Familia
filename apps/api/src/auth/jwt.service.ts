import { randomBytes } from "node:crypto";

import { sha256 } from "@familia/crypto";
import { Injectable, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import jwt from "jsonwebtoken";

import { secretSetting, wholeNumberSetting } from "../common/environment";

export type AccessTokenPayload = {
  sub: string; // userId
  sid: string; // sessionId
  email: string | null;
};

@Injectable()
export class JwtService implements OnModuleInit {
  private secret = "";
  private accessTtlSeconds = 900;
  private refreshTtlSeconds = 60 * 60 * 24 * 30;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    // In development without one, everyone is signed out when this restarts.
    this.secret = secretSetting(this.config, "JWT_SECRET");
    this.accessTtlSeconds = this.seconds("JWT_ACCESS_TTL_SECONDS", this.accessTtlSeconds);
    this.refreshTtlSeconds = this.seconds("JWT_REFRESH_TTL_SECONDS", this.refreshTtlSeconds);
  }

  /** At most a year. */
  private seconds(name: string, otherwise: number): number {
    const value = this.config.get<string>(name);
    return wholeNumberSetting(value, name, { otherwise, min: 1, max: 60 * 60 * 24 * 365 });
  }

  signAccessToken(payload: AccessTokenPayload): string {
    return jwt.sign(payload, this.secret, {
      algorithm: "HS256",
      expiresIn: this.accessTtlSeconds,
    });
  }

  verifyAccessToken(token: string): AccessTokenPayload | null {
    try {
      const decoded = jwt.verify(token, this.secret, { algorithms: ["HS256"] });
      if (typeof decoded !== "object" || decoded === null) return null;
      const p = decoded as Partial<AccessTokenPayload> & { exp?: number };
      if (typeof p.sub !== "string" || typeof p.sid !== "string") return null;
      return { sub: p.sub, sid: p.sid, email: p.email ?? null };
    } catch {
      return null;
    }
  }

  // Refresh tokens are opaque (NOT JWTs). Caller stores sha256 in DB.
  generateRefreshToken(): { token: string; hash: string; expiresAt: Date } {
    const token = randomBytes(48).toString("base64url");
    return {
      token,
      hash: sha256(token),
      expiresAt: new Date(Date.now() + this.refreshTtlSeconds * 1000),
    };
  }

  hashRefreshToken(token: string): string {
    return sha256(token);
  }

  get accessTtl(): number {
    return this.accessTtlSeconds;
  }
}
