import { POLICY_VERSION } from "@familia/consent-engine";
import { invite as inviteFsm } from "@familia/state-machines";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";

import { AcceptInviteDto, CreateInviteDto } from "./dto";
import { hashInviteToken, issueInviteToken } from "./invite-token";

import type { RelationshipType } from "@familia/domain";
import type { Prisma } from "@prisma/client";

// previewByToken runs before sign-in, for whoever holds the link. This is no
// user's ID, so row-level security shows it no user's data.
const SIGNED_OUT = "signed-out";

// The invite was answered, revoked or marked as expired a moment earlier.
const NO_LONGER_OPEN = "this invite is no longer open";

/** What app.find_family_invite() tells the person who holds the link. */
type InviteForToken = {
  id: string;
  senderUserId: string;
  senderFirstName: string;
  proposedRelationship: string;
  state: string;
  expiresAt: Date;
};

type ReqMeta = { actorUserId: string; clientIp?: string | null };

@Injectable()
export class FamilyService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  // ─── Sender-side ────────────────────────────────────────────────────────

  async createInvite(dto: CreateInviteDto, meta: ReqMeta) {
    const issued = issueInviteToken();
    return this.db.run(meta.actorUserId, async (tx) => {
      const created = await tx.familyInvite.create({
        data: {
          senderUserId: meta.actorUserId,
          proposedRelationship: dto.proposedRelationship,
          proposedBiologicalLink: dto.proposedBiologicalLink ?? null,
          proposedPreset: "none",
          state: "pending",
          tokenHash: issued.hash,
          expiresAt: issued.expiresAt,
        },
      });

      await this.audit.write(
        {
          eventType: "invite.created",
          subjectId: created.id,
          actorUserId: meta.actorUserId,
          targetUserId: meta.actorUserId,
          fromState: null,
          toState: "pending",
          metadata: { proposedRelationship: dto.proposedRelationship },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );
      await this.audit.write(
        {
          eventType: "invite.sent",
          subjectId: created.id,
          actorUserId: meta.actorUserId,
          targetUserId: meta.actorUserId,
          fromState: "created",
          toState: "pending",
          metadata: {},
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );

      return {
        id: created.id,
        state: created.state,
        expiresAt: created.expiresAt.toISOString(),
        proposedRelationship: created.proposedRelationship,
        // Plaintext token is returned ONCE here. Only the sender ever sees it
        // again as a hash in the DB.
        token: issued.token,
      };
    });
  }

  async listOutgoing(meta: ReqMeta) {
    return this.db.read(meta.actorUserId, (tx) =>
      tx.familyInvite.findMany({
        where: { senderUserId: meta.actorUserId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          proposedRelationship: true,
          state: true,
          createdAt: true,
          expiresAt: true,
          recipientUserId: true,
        },
      }),
    );
  }

  // ─── Relationships + Grants ────────────────────────────────────────────

  async listRelationships(meta: ReqMeta) {
    const [rows, relatives] = await this.db.read(meta.actorUserId, async (tx) => [
      // Without a type, they only muted the person.
      await tx.familyRelationship.findMany({
        where: { userId: meta.actorUserId, type: { not: null } },
        orderBy: { createdAt: "desc" },
      }),
      await tx.$queryRaw<{ id: string; firstName: string; lastName: string | null }[]>`
        SELECT id, "firstName", "lastName" FROM app.relatives()
        UNION
        SELECT "userId", "firstName", "lastName" FROM app.connected_people()`,
    ]);
    const byId = new Map(relatives.map((relative) => [relative.id, relative]));
    return rows.flatMap((r) => {
      const relatedUser = byId.get(r.relatedUserId ?? "");
      // Left out, as after someone left. A name that goes blank would tell of a block.
      if (!relatedUser) return [];
      return {
        id: r.id,
        type: r.type,
        // What this person said themselves.
        biologicalLink: r.biologicalLink,
        visibility: r.visibility,
        doNotAlert: r.doNotAlert,
        deceased: r.deceased,
        createdAt: r.createdAt,
        relatedUser,
      };
    });
  }

  async listOutgoingGrants(meta: ReqMeta) {
    return this.db.read(meta.actorUserId, (tx) =>
      tx.consentGrant.findMany({
        where: { grantorUserId: meta.actorUserId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          recipientUserId: true,
          preset: true,
          scopes: true,
          purposes: true,
          disclosureModeDefault: true,
          state: true,
          validFrom: true,
          validUntil: true,
          createdAt: true,
        },
      }),
    );
  }

  /**
   * Removes a family relationship for both people, ends the open invites of each for
   * the other, revokes all active consent grants between them, in either direction,
   * and audits each change. See docs/05 §13 + docs/13 §2.
   */
  async removeRelationship(relationshipId: string, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      const rel = await tx.familyRelationship.findUnique({ where: { id: relationshipId } });
      if (!rel?.type) throw new NotFoundException();
      if (rel.userId !== meta.actorUserId) {
        throw new ForbiddenException("you can only remove your own relationships");
      }
      const otherId = rel.relatedUserId;
      const [result] = await tx.$queryRaw<{ revoked: { id: string; state: string }[] | null }[]>`
        SELECT app.remove_family_relationship(${rel.id}, ${inverseRelationship(rel.type)})
          AS revoked`;
      // It was removed since it was read above, for example by a double click.
      if (!result?.revoked) throw new NotFoundException();
      const grants = result.revoked;

      // In the log of both: what someone does with a connection is about them too.
      for (const targetUserId of new Set([meta.actorUserId, otherId ?? meta.actorUserId])) {
        await this.audit.write(
          {
            eventType: "comanager.removed", // closest existing event; relationship removal also covers managed cases
            subjectId: rel.id,
            actorUserId: meta.actorUserId,
            targetUserId,
            fromState: "active",
            toState: "removed",
            metadata: { type: rel.type, cascadedGrants: grants.length },
            policyVersion: POLICY_VERSION,
            requestSource: "api",
            clientIp: meta.clientIp ?? null,
          },
          tx,
        );
      }
      for (const grant of grants) {
        await this.audit.write(
          {
            eventType: "consent.revoked",
            subjectId: grant.id,
            actorUserId: meta.actorUserId,
            targetUserId: otherId ?? meta.actorUserId,
            fromState: grant.state,
            toState: "revoked",
            metadata: { reason: "relationship_removed" },
            policyVersion: POLICY_VERSION,
            requestSource: "api",
            clientIp: meta.clientIp ?? null,
          },
          tx,
        );
      }

      return { ok: true, revokedGrants: grants.length };
    });
  }

  async revokeGrant(grantId: string, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      const g = await tx.consentGrant.findUnique({ where: { id: grantId } });
      if (!g) throw new NotFoundException();
      if (g.grantorUserId !== meta.actorUserId) {
        throw new ForbiddenException("only the grantor can revoke a grant");
      }
      if (g.state === "revoked" || g.state === "expired" || g.state === "superseded") {
        return { ok: true, alreadyTerminal: g.state };
      }
      await tx.consentGrant.update({
        where: { id: g.id },
        data: { state: "revoked" },
      });
      await this.audit.write(
        {
          eventType: "consent.revoked",
          subjectId: g.id,
          actorUserId: meta.actorUserId,
          targetUserId: g.recipientUserId,
          fromState: g.state,
          toState: "revoked",
          metadata: { preset: g.preset },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );
      return { ok: true };
    });
  }

  async revoke(inviteId: string, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      const inv = await tx.familyInvite.findUnique({ where: { id: inviteId } });
      if (!inv) throw new NotFoundException();
      if (inv.senderUserId !== meta.actorUserId) {
        throw new ForbiddenException("only the sender can revoke an invite");
      }
      const next = inviteFsm.nextInviteState(inv.state as never, { type: "revoke" });
      if (typeof next !== "string") {
        throw new ConflictException(`cannot revoke from state ${inv.state}`);
      }

      // Only from the state read above: if the invite was accepted in between,
      // the two are connected, and the sender must not be told otherwise.
      const { count } = await tx.familyInvite.updateMany({
        where: { id: inviteId, state: inv.state },
        data: { state: next, revokedAt: new Date() },
      });
      if (count === 0) throw new ConflictException(NO_LONGER_OPEN);

      await this.audit.write(
        {
          eventType: "invite.revoked",
          subjectId: inviteId,
          actorUserId: meta.actorUserId,
          targetUserId: meta.actorUserId,
          fromState: inv.state,
          toState: next,
          metadata: {},
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );
      return { state: next };
    });
  }

  // ─── Recipient-side (token-bearing) ────────────────────────────────────

  async previewByToken(token: string) {
    return this.withInvite(token, SIGNED_OUT, async (_tx, inv) => ({
      id: inv.id,
      state: inv.state,
      proposedRelationship: inv.proposedRelationship,
      // Nothing else about them. Blank if they have none.
      senderFirstName: inv.senderFirstName,
      expiresAt: inv.expiresAt.toISOString(),
    }));
  }

  async accept(token: string, dto: AcceptInviteDto, meta: ReqMeta) {
    return this.withInvite(token, meta.actorUserId, async (tx, inv) => {
      if (inv.senderUserId === meta.actorUserId) {
        throw new ConflictException("you cannot accept your own invite");
      }
      const next = inviteFsm.nextInviteState(inv.state as never, { type: "accept" });
      if (typeof next !== "string") {
        // Allow direct pending → accepted as a Sprint-1 simplification.
        // The state machine routes through consumed_pending_acceptance; we
        // handle both the open + accept atomically here.
        const consumed = inviteFsm.nextInviteState(inv.state as never, { type: "open" });
        if (typeof consumed !== "string") {
          throw new ConflictException(`cannot accept from state ${inv.state}`);
        }
        const accepted = inviteFsm.nextInviteState(consumed as never, { type: "accept" });
        if (typeof accepted !== "string") {
          throw new ConflictException(`cannot accept from state ${inv.state}`);
        }
      }

      const acceptedRel = dto.acceptedRelationship ?? inv.proposedRelationship;

      // Both sides of the relationship.
      const [result] = await tx.$queryRaw<{ accepted: boolean }[]>`
        SELECT app.accept_family_invite(
          ${hashInviteToken(token)}, ${acceptedRel}, ${inverseRelationship(acceptedRel)},
          ${dto.biologicalLink ?? null}::boolean
        ) AS accepted`;
      if (!result?.accepted) throw new ConflictException(NO_LONGER_OPEN);

      // In the log of both: what someone does with a connection is about them too.
      for (const targetUserId of new Set([meta.actorUserId, inv.senderUserId])) {
        await this.audit.write(
          {
            eventType: "invite.accepted",
            subjectId: inv.id,
            actorUserId: meta.actorUserId,
            targetUserId,
            fromState: inv.state,
            toState: "accepted",
            metadata: { acceptedRelationship: acceptedRel },
            policyVersion: POLICY_VERSION,
            requestSource: "api",
            clientIp: meta.clientIp ?? null,
          },
          tx,
        );
      }

      return { state: "accepted", relationship: acceptedRel };
    });
  }

  async decline(token: string, meta: ReqMeta) {
    return this.withInvite(token, meta.actorUserId, async (tx, inv) => {
      if (inv.senderUserId === meta.actorUserId) {
        throw new ConflictException("you cannot decline your own invite");
      }
      // The state machine routes pending → consumed_pending_acceptance → declined.
      // Collapse to one transition for Sprint-1.
      const [result] = await tx.$queryRaw<{ declined: boolean }[]>`
        SELECT app.decline_family_invite(${hashInviteToken(token)}) AS declined`;
      if (!result?.declined) throw new ConflictException(NO_LONGER_OPEN);

      // In the log of both: what someone does with a connection is about them too.
      for (const targetUserId of new Set([meta.actorUserId, inv.senderUserId])) {
        await this.audit.write(
          {
            eventType: "invite.declined",
            subjectId: inv.id,
            actorUserId: meta.actorUserId,
            targetUserId,
            fromState: inv.state,
            toState: "declined",
            metadata: {},
            policyVersion: POLICY_VERSION,
            requestSource: "api",
            clientIp: meta.clientIp ?? null,
          },
          tx,
        );
      }

      return { state: "declined" };
    });
  }

  // ─── helpers ────────────────────────────────────────────────────────────

  /** Runs `fn` with the open invite that `token` belongs to. */
  private async withInvite<T>(
    token: string,
    userId: string,
    fn: (tx: Prisma.TransactionClient, inv: InviteForToken) => Promise<T>,
  ): Promise<T> {
    const hash = hashInviteToken(token);
    const run = userId === SIGNED_OUT ? "runForAnyAccount" : "run";
    // eslint-disable-next-line security/detect-object-injection -- one of two names
    const result = await this.db[run](userId, async (tx) => {
      const [inv] = await tx.$queryRaw<InviteForToken[]>`
        SELECT * FROM app.find_family_invite(${hash})`;
      if (!inv) throw new NotFoundException("invite not found");
      // Returned, not thrown: the lookup may just have marked it as expired, and
      // throwing would undo that.
      if (inv.state === "expired" || inv.expiresAt.getTime() < Date.now())
        return "expired" as const;
      if (inv.state === "revoked" || inv.state === "declined" || inv.state === "accepted") {
        throw new NotFoundException(`invite ${inv.state}`);
      }
      return { value: await fn(tx, inv) };
    });
    if (result === "expired") throw new NotFoundException("invite expired");
    return result.value;
  }
}

const INVERSE = new Map<string, string>(
  (
    [
      ["parent", "child"],
      ["adoptive_parent", "adopted_child"],
      ["step_parent", "step_child"],
      ["foster_parent", "foster_child"],
      ["grandparent", "grandchild"],
      ["aunt_uncle", "niece_nephew"],
      ["guardian", "legal_dependent"],
      ["caregiver", "care_recipient"],
    ] satisfies [RelationshipType, RelationshipType][]
  ).flatMap(([one, other]) => [
    [one, other],
    [other, one],
  ]),
);

/** What I am to someone who is `type` to me. The same word for all others, such as cousins. */
export const inverseRelationship = (type: string): string => INVERSE.get(type) ?? type;
