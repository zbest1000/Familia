// Teen accounts: a teen's link for a guardian, what the guardian confirms and can end, and the
// little that a guardian sees. The rules are in teen.ts of @familia/domain, and the database
// checks each of them again: see the migration teen_accounts.
//
// A teen without a guardian can't use their account yet, so their side works in
// any state of an account. It reads and saves nothing about health.

import { POLICY_VERSION } from "@familia/consent-engine";
import { countingVersions } from "@familia/copy";
import { decryptField, encryptField, generateToken, sha256 } from "@familia/crypto";
import {
  type EmergencyView,
  type GuardianNoticeKind,
  type GuardianRelationship,
} from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { accountState } from "../account/account-state";
import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { webOrigins } from "../common/web-origins";
import { EmailService } from "../email/email.service";

import { type ConfirmGuardianDto, isNewestStatement } from "./dto";
import { whatTeenSharesWithGuardian } from "./what-teens-share";

const { terms, health_data } = countingVersions();

type Meta = { userId: string; clientIp: string | null };

type LinkRow = {
  id: string;
  side: "guardian" | "teen";
  firstName: string;
  lastName: string | null;
  age: number | null;
  relationship: GuardianRelationship;
  confirmedAt: Date;
  cardOpenedAt: Date | null;
};

/** Raw rows come with a time that has no zone. It is in UTC. */
const iso = (time: Date) => time.toISOString();

@Injectable()
export class GuardiansService {
  private readonly page: string;

  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
    config: ConfigService,
  ) {
    this.page = `${webOrigins(config)[0]}/guardian`;
  }

  /** Both sides of it: my guardian if I am a teen, and the teens whose guardian I am. */
  async mine(userId: string) {
    return this.db.runForAnyAccount(userId, async (tx) => {
      const links = await tx.$queryRaw<LinkRow[]>`SELECT * FROM app.my_guardian_links()`;
      const guardian = links.find(({ side }) => side === "guardian");
      const teens = [];
      // Someone else's name and age are only for an account that can be used.
      if ((await accountState(tx, userId)) === "ready") {
        for (const link of links.filter(({ side }) => side === "teen")) {
          const reading: ReadTx = tx;
          teens.push({
            id: link.id,
            firstName: link.firstName,
            lastName: link.lastName,
            age: link.age,
            relationship: link.relationship,
            confirmedAt: iso(link.confirmedAt),
            shares: await whatTeenSharesWithGuardian(reading, {
              linkId: link.id,
              guardianUserId: userId,
            }),
          });
        }
      }
      const notices = await tx.guardianNotice.findMany({
        where: { userId, seenAt: null },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: 10,
        select: { id: true, kind: true, otherName: true, familyProposed: true, createdAt: true },
      });
      return {
        guardian: guardian
          ? {
              firstName: guardian.firstName,
              lastName: guardian.lastName,
              relationship: guardian.relationship,
              confirmedAt: iso(guardian.confirmedAt),
              cardOpenedAt: guardian.cardOpenedAt && iso(guardian.cardOpenedAt),
            }
          : null,
        teens,
        notices: notices.map(({ id, kind, otherName, familyProposed, createdAt }) => ({
          id,
          kind: kind as GuardianNoticeKind,
          name: otherName,
          familyProposed,
          createdAt: iso(createdAt),
        })),
      };
    });
  }

  async seeNotices(userId: string): Promise<void> {
    await this.db.runForAnyAccount(
      userId,
      (tx) => tx.$queryRaw`SELECT app.see_guardian_notices()::text`,
    );
  }

  // ─── The teen's side ────────────────────────────────────────────────────

  /** Makes the link for a guardian, and ends the one before. Never log it. */
  async invite({ userId, clientIp }: Meta): Promise<{ url: string; expiresAt: string }> {
    const token = generateToken(32);
    const hash = sha256(token);
    return this.db.runForAnyAccount(userId, async (tx) => {
      // The details and the agreements come first, and none of this is for an adult.
      if ((await accountState(tx, userId)) !== "needs_guardian") {
        throw new ConflictException({ error: "no_guardian_needed" });
      }
      const [made] = await tx.$queryRaw<{ expiresAt: Date | null }[]>`
        SELECT app.set_guardian_invite(${hash}, ${encryptField(token, contextOf(hash))})
          AS "expiresAt"`;
      if (!made?.expiresAt) throw new ConflictException({ error: "no_guardian_needed" });
      await this.write(tx, "guardian.invited", { userId, clientIp });
      return { url: this.urlOf(token), expiresAt: iso(made.expiresAt) };
    });
  }

  /** The link that works now, to show it again. */
  async currentInvite(userId: string): Promise<{ url: string; expiresAt: string } | null> {
    return this.db.runForAnyAccount(userId, async (tx) => {
      const [link] = await tx.$queryRaw<
        { tokenHash: string; tokenEncrypted: string; expiresAt: Date }[]
      >`SELECT * FROM app.my_guardian_invite()`;
      if (!link) return null;
      const token = decryptField(link.tokenEncrypted, contextOf(link.tokenHash));
      return { url: this.urlOf(token), expiresAt: iso(link.expiresAt) };
    });
  }

  async endInvite({ userId, clientIp }: Meta): Promise<void> {
    await this.db.runForAnyAccount(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ ended: boolean }[]>`
        SELECT app.end_guardian_invite() AS ended`;
      if (row?.ended) await this.write(tx, "guardian.invite_ended", { userId, clientIp });
    });
  }

  // ─── The guardian's side ────────────────────────────────────────────────

  /** Whose link it is. The same 404 for one that never was, is over, or is my own. */
  async preview(token: string, userId: string) {
    return this.db.read(userId, async (tx) => {
      const [teen] = await tx.$queryRaw<
        { firstName: string; lastName: string | null; age: number }[]
      >`SELECT * FROM app.preview_guardian_invite(${sha256(token)})`;
      if (!teen) throw linkOver();
      return teen;
    });
  }

  async confirm(sent: ConfirmGuardianDto, { userId }: Meta): Promise<{ id: string }> {
    if (!isNewestStatement(sent.statement)) throw new ConflictException({ error: "text_changed" });
    return this.db.runWithAccount(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ id: string | null }[]>`
        SELECT app.confirm_guardian(${sha256(sent.token)}, ${sent.relationship},
          ${sent.statement}, ${POLICY_VERSION}, ${terms}::text[], ${health_data}::text[]) AS id`;
      if (!row?.id) throw linkOver();
      if (row.id === "full") throw new ConflictException({ error: "too_many_teens" });
      return { id: row.id };
    });
  }

  /** The teen's account is paused at once. They get a notice in the app, and an email. */
  async end(linkId: string, { userId }: Meta): Promise<void> {
    const ended = await this.db.run(
      userId,
      (tx) =>
        tx.$queryRaw<{ tell: string | null }[]>`
          SELECT * FROM app.end_guardian_link(${linkId}, ${POLICY_VERSION})`,
    );
    if (ended.length === 0) throw new NotFoundException();
    // Not awaited: it has ended, whatever becomes of the email.
    for (const { tell } of ended) if (tell) void this.email.notifyGuardianEnded({ to: tell });
  }

  /** As a stranger with its code sees it. The teen's log says that it was opened, and by whom. */
  async emergencyCard(linkId: string, userId: string): Promise<{ card: EmergencyView | null }> {
    return this.db.run(userId, async (tx) => {
      const [row] = await tx.$queryRaw<{ card: EmergencyView | null }[]>`
        SELECT * FROM app.guardian_emergency_card(${linkId}, ${POLICY_VERSION},
          ${terms}::text[], ${health_data}::text[])`;
      if (!row) throw new NotFoundException();
      return { card: row.card };
    });
  }

  private urlOf(token: string): string {
    return `${this.page}#${token}`;
  }

  /** What a teen did with their own link. What reaches someone else is logged in the database. */
  private async write(
    tx: Parameters<AuditService["write"]>[1],
    eventType: "guardian.invited" | "guardian.invite_ended",
    { userId, clientIp }: Meta,
  ): Promise<void> {
    await this.audit.write(
      {
        ...{ eventType, subjectId: userId, actorUserId: userId, targetUserId: userId },
        ...{ fromState: null, toState: null, metadata: {} },
        ...{ policyVersion: POLICY_VERSION, requestSource: "api", clientIp },
      },
      tx,
    );
  }
}

const contextOf = (tokenHash: string) => `guardianInvite:${tokenHash}`;
const linkOver = () => new NotFoundException({ error: "link_over" });
