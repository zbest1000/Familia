import { POLICY_VERSION } from "@familia/consent-engine";
import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";

import type { RelationshipAnswer, RelationshipType } from "@familia/domain";

/** It never says about whom: today's name would let them follow someone who has gone. */
type Note = {
  id: string;
  type: RelationshipAnswer;
  biologicalLink: boolean | null;
  createdAt: Date;
};

type ReqMeta = { actorUserId: string; clientIp?: string | null };

@Injectable()
export class FamilyService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  // ─── Relationships + Grants ────────────────────────────────────────────

  async listRelationships(meta: ReqMeta) {
    const [rows, people] = await this.db.read(meta.actorUserId, async (tx) => [
      // Without a type, they only muted the person.
      await tx.familyRelationship.findMany({
        where: { userId: meta.actorUserId, type: { not: null } },
        orderBy: { createdAt: "desc" },
      }),
      await tx.$queryRaw<{ id: string; firstName: string; lastName: string | null }[]>`
        SELECT "userId" AS id, "firstName", "lastName" FROM app.connected_people()`,
    ]);
    const byId = new Map(people.map((person) => [person.id, person]));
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

  listNotes(userId: string): Promise<Note[]> {
    return this.db.read(
      userId,
      (tx) =>
        tx.privateNote.findMany({
          where: { userId },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          select: { id: true, type: true, biologicalLink: true, createdAt: true },
        }) as Promise<Note[]>,
    );
  }

  async deleteNote(id: string, { userId, clientIp }: { userId: string; clientIp: string | null }) {
    await this.db.run(userId, async (tx) => {
      const { count } = await tx.privateNote.deleteMany({ where: { id, userId } });
      if (count === 0) throw new NotFoundException({ error: "not_found" });
      await this.audit.write(
        {
          eventType: "family.note_deleted",
          subjectId: id,
          actorUserId: userId,
          targetUserId: userId,
          fromState: null,
          toState: null,
          metadata: {},
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp,
        },
        tx,
      );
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
