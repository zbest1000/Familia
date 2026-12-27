import { decryptField, encryptField, generateToken, sha256 } from "@familia/crypto";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { webOrigins } from "../common/web-origins";

import type { ReadTx } from "../common/user-db.service";
import type { Prisma } from "@prisma/client";

export type FamilyLink = { url: string; expiresAt: Date };

/**
 * The link that people join a family with. Its token is in the fragment, which browsers
 * send to nobody. We keep a hash to find it by, and the token encrypted, so that the
 * creator can show it again. Never log it, or put it anywhere but in the body of an answer.
 */
@Injectable()
export class FamilyLinksService {
  private readonly page: string;

  constructor(config: ConfigService) {
    this.page = `${webOrigins(config)[0]}/join`;
  }

  /** Makes a link, and ends the one before. Null if the family is not mine to manage. */
  async replace(tx: Prisma.TransactionClient, familyId: string): Promise<FamilyLink | null> {
    const token = generateToken(32);
    const hash = sha256(token);
    const [made] = await tx.$queryRaw<{ expiresAt: Date | null }[]>`
      SELECT app.set_family_link(${familyId}, ${hash}, ${encryptField(token, contextOf(hash))})
        AS "expiresAt"`;
    return made?.expiresAt ? { url: this.urlOf(token), expiresAt: made.expiresAt } : null;
  }

  /** Whether a link works now, also if we can't read its token any more. */
  async exists(tx: ReadTx, familyId: string): Promise<boolean> {
    const links = await tx.$queryRaw<unknown[]>`SELECT 1 FROM app.family_link(${familyId})`;
    return links.length > 0;
  }

  /** The link that works now. Null if there is none, or the family is not mine to manage. */
  async current(tx: ReadTx, familyId: string): Promise<FamilyLink | null> {
    const [link] = await tx.$queryRaw<
      { tokenHash: string; tokenEncrypted: string; expiresAt: Date }[]
    >`SELECT * FROM app.family_link(${familyId})`;
    if (!link) return null;
    const token = decryptField(link.tokenEncrypted, contextOf(link.tokenHash));
    return { url: this.urlOf(token), expiresAt: link.expiresAt };
  }

  private urlOf(token: string): string {
    return `${this.page}#${token}`;
  }
}

const contextOf = (tokenHash: string) => `familyLink:${tokenHash}`;
