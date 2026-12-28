import { POLICY_VERSION } from "@familia/consent-engine";
import { countingVersions } from "@familia/copy";
import { generateToken, sha256 } from "@familia/crypto";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { UserDbService } from "../common/user-db.service";
import { webOrigins } from "../common/web-origins";
import { EmailService } from "../email/email.service";

import { EmergencyService, type Meta } from "./emergency.service";

import type { EmergencyView } from "@familia/domain";

const { terms, health_data } = countingVersions();
const MOST_OPENINGS = 20;

/**
 * The code that opens the card without signing in. We keep only a hash of its token, so a lost
 * one is replaced and not shown again. Never log the token, or put it anywhere but in the body
 * of an answer.
 */
@Injectable()
export class EmergencyLinksService {
  private readonly page: string;

  constructor(
    config: ConfigService,
    private readonly userDb: UserDbService,
    private readonly cards: EmergencyService,
    private readonly email: EmailService,
  ) {
    this.page = `${webOrigins(config)[0]}/e`;
  }

  /** Whether it is on, and when the card was last opened with it, or with one before it. */
  async current(userId: string) {
    return this.userDb.read(userId, async (tx) => {
      const link = await tx.emergencyLink.findUnique({
        where: { userId },
        select: { createdAt: true },
      });
      const openings = await tx.$queryRaw<{ createdAt: Date }[]>`
        SELECT "createdAt" FROM app.audit_trail(false, 'emergency.access_used', NULL,
          ${MOST_OPENINGS}::int)`;
      return { link, openings: openings.map(({ createdAt }) => createdAt.toISOString()) };
    });
  }

  /** The one before stops working at once. */
  async turnOn(meta: Meta): Promise<{ url: string; createdAt: Date }> {
    const { userId } = meta;
    const token = generateToken(32);
    const fresh = { tokenHash: sha256(token), createdAt: new Date(), toldAt: null };
    await this.userDb.run(userId, async (tx) => {
      if ((await tx.emergencyCard.count({ where: { userId } })) === 0) {
        throw new ConflictException({ error: "no_card" });
      }
      await tx.emergencyLink.upsert({
        where: { userId },
        create: { userId, ...fresh },
        update: fresh,
      });
      await this.cards.changed("link_on", meta, tx);
    });
    // In the fragment, which browsers send to nobody.
    return { url: `${this.page}#${token}`, createdAt: fresh.createdAt };
  }

  /** Nothing happens if it was off already. */
  async turnOff(meta: Meta): Promise<void> {
    await this.userDb.run(meta.userId, async (tx) => {
      const { count } = await tx.emergencyLink.deleteMany({ where: { userId: meta.userId } });
      if (count > 0) await this.cards.changed("link_off", meta, tx);
    });
  }

  /**
   * For anyone who has the code. The same 404 for a wrong one, for one that was replaced or
   * switched off, and for an account that can't be used.
   */
  async open(token: string): Promise<{ card: EmergencyView }> {
    const [opened] = await this.userDb.asNobody(
      (tx) => tx.$queryRaw<{ card: EmergencyView; tell: string | null }[]>`
        SELECT card, tell FROM app.open_emergency_card(${sha256(token)}, ${terms}::text[],
          ${health_data}::text[], ${POLICY_VERSION})`,
    );
    if (!opened) throw new NotFoundException({ error: "not_found" });
    // Not awaited: whoever stands there should not wait for our email.
    if (opened.tell) void this.email.notifyEmergencyCardOpened({ to: opened.tell });
    return { card: opened.card };
  }
}
