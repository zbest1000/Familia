import { sha256 } from "@familia/crypto";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { UserDbService } from "../common/user-db.service";
import { webOrigins } from "../common/web-origins";

import { EmergencyService, type Meta } from "./emergency.service";
import { applePass } from "./wallet/apple-pass";
import { googleSaveLink } from "./wallet/google-pass";
import { Wallets } from "./wallet/wallet-settings";

import type { WalletCard } from "./wallet/card";

type Asked = { token: string; withName: boolean };

/**
 * Cards for Google Wallet and Apple Wallet. They have the person's code and nothing about
 * health: see wallet/card.ts. Like the code, a card is only ever in the body of an answer.
 */
@Injectable()
export class EmergencyWalletService {
  private readonly origin: string;

  constructor(
    config: ConfigService,
    private readonly wallets: Wallets,
    private readonly userDb: UserDbService,
    private readonly cards: EmergencyService,
  ) {
    this.origin = webOrigins(config)[0] ?? "";
  }

  offered(): { google: boolean; apple: boolean } {
    return { google: this.wallets.google !== null, apple: this.wallets.apple !== null };
  }

  async google(asked: Asked, meta: Meta): Promise<{ url: string }> {
    const settings = this.wallets.google;
    if (!settings) throw notOffered();
    const card = await this.cardOf(asked, meta);
    return { url: googleSaveLink(card, settings, { origin: this.origin, at: new Date() }) };
  }

  async apple(asked: Asked, meta: Meta): Promise<Buffer> {
    const settings = this.wallets.apple;
    if (!settings) throw notOffered();
    return applePass(await this.cardOf(asked, meta), settings, { at: new Date() });
  }

  /**
   * We keep only a hash of the code, so the page sends the code itself, right after it was
   * made. 409 `code_changed` unless it is the one that this person has now.
   */
  private async cardOf({ token, withName }: Asked, meta: Meta): Promise<WalletCard> {
    const { userId } = meta;
    const firstName = await this.userDb.run(userId, async (tx) => {
      const where = { userId, tokenHash: sha256(token) };
      if ((await tx.emergencyLink.count({ where })) === 0) {
        throw new ConflictException({ error: "code_changed" });
      }
      await this.cards.changed("wallet", meta, tx);
      if (!withName) return null;
      const person = await tx.user.findUnique({
        where: { id: userId },
        select: { firstName: true },
      });
      return person?.firstName ? shortened(person.firstName) : null;
    });
    return { url: `${this.origin}/e#${token}`, firstName };
  }
}

/** As for a route that does not exist. */
const notOffered = () => new NotFoundException({ error: "not_found" });

const MOST_NAME_BYTES = 60;

/** A link for Google Wallet may not be longer than 1,800 characters, and the name is in it. */
function shortened(name: string): string {
  const letters = [...name.trim()];
  while (Buffer.byteLength(letters.join("")) > MOST_NAME_BYTES) letters.pop();
  return letters.join("").trim();
}
