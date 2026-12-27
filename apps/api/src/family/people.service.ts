// What I say about someone in my families: how we are related, whether I want alerts from
// them, and a block. The database decides about whom, and what they learn of it: see the
// migration "family_answers". They never learn of a mute or a block, and what I say about
// blood is for nobody else.

import { POLICY_VERSION } from "@familia/consent-engine";
import { type AuditEventType, RelationshipAnswer } from "@familia/domain";
import { Injectable, NotFoundException } from "@nestjs/common";
import { type Prisma } from "@prisma/client";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";

import { inverseRelationship } from "./family.service";

import type { SetRelationshipDto } from "./dto";

type Tx = Prisma.TransactionClient;
type Meta = { userId: string; clientIp: string | null };

type Answers = {
  type: RelationshipAnswer | null;
  biologicalLink: boolean | null;
  muted: boolean;
  theirType: RelationshipAnswer | null;
};
type BlockedPerson = {
  userId: string;
  firstName: string | null;
  lastName: string | null;
  blockedAt: Date;
};

/** The same for someone unknown, not connected now, or with a block between us. */
const notFound = () => new NotFoundException({ error: "not_found" });

@Injectable()
export class PeopleService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  async answersWith(person: string, userId: string) {
    const [answers] = await this.db.read(
      userId,
      (tx) => tx.$queryRaw<Answers[]>`SELECT * FROM app.answers_with(${person})`,
    );
    if (!answers) throw notFound();
    const { type, biologicalLink, muted, theirType } = answers;
    return {
      mine: { type, biologicalLink },
      theirs: theirType,
      suggested: suggestionFor(theirType),
      muted,
    };
  }

  setRelationship(
    person: string,
    { type, biologicalLink }: SetRelationshipDto,
    meta: Meta,
  ): Promise<void> {
    const keep = biologicalLink === undefined;
    return this.change(
      meta,
      "family.relationship_changed",
      (tx) => tx.$queryRaw`
        SELECT app.set_relationship(
          ${person}, ${type}, ${biologicalLink ?? null}::boolean, ${keep}) AS done`,
    );
  }

  setMuted(person: string, muted: boolean, meta: Meta): Promise<void> {
    return this.change(
      meta,
      "family.alerts_setting_changed",
      (tx) => tx.$queryRaw`SELECT app.set_muted(${person}, ${muted}) AS done`,
    );
  }

  /** Works for someone I am or was connected with at any time. Gives nothing away about them. */
  block(person: string, meta: Meta): Promise<void> {
    return this.change(
      meta,
      "family.person_blocked",
      (tx) => tx.$queryRaw`SELECT app.block_person(${person}) AS done`,
    );
  }

  unblock(person: string, meta: Meta): Promise<void> {
    return this.change(
      meta,
      "family.person_unblocked",
      (tx) => tx.$queryRaw`SELECT app.unblock_person(${person}) AS done`,
    );
  }

  /** Whom I blocked. The name is the one I could see then, if there was one. */
  blockedPeople(userId: string): Promise<BlockedPerson[]> {
    return this.db.read(
      userId,
      (tx) => tx.$queryRaw<BlockedPerson[]>`SELECT * FROM app.blocked_people()`,
    );
  }

  /** In the log of whoever did it, without who it is about: the log names nobody. */
  private async change(
    { userId, clientIp }: Meta,
    eventType: AuditEventType,
    change: (tx: Tx) => Promise<{ done: boolean }[]>,
  ): Promise<void> {
    await this.db.run(userId, async (tx) => {
      const [result] = await change(tx);
      if (!result?.done) throw notFound();
      await this.audit.write(
        {
          eventType,
          subjectId: userId,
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
}

/** What they are to me, going by what they said that I am to them. For me to confirm. */
function suggestionFor(theirs: RelationshipAnswer | null): RelationshipAnswer | null {
  if (!theirs || theirs === "not_sure" || theirs === "custom") return null;
  return RelationshipAnswer.parse(inverseRelationship(theirs));
}
