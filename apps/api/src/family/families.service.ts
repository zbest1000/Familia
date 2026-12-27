// Families that people create and join by link. The database decides who may do what, and
// what one person learns about another: see the migration "families". It refuses without a
// reason, so everything about a family that is not mine gets the same answer here.

import { POLICY_VERSION } from "@familia/consent-engine";
import { countingVersions } from "@familia/copy";
import { sha256 } from "@familia/crypto";
import { type AuditEventType, FAMILY_LIMITS, type NoticeKind } from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { accountNotReady, accountState } from "../account/account-state";
import { acceptText } from "../account/agreements";
import { requireNewest } from "../account/rules";
import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { EmailService } from "../email/email.service";

import { type FamilyLink, FamilyLinksService } from "./family-links.service";

import type { AgreeDto, AskToJoinDto, CreateFamilyDto } from "./dto";

type Tx = Prisma.TransactionClient;
type Meta = { userId: string; clientIp: string | null };

type MyFamily = {
  id: string;
  name: string;
  isCreator: boolean;
  creatorFirstName: string;
  /** Null if I am not the creator. */
  openRequests: number | null;
  /** Whom I asked to take over. Null if nobody has to answer, or I am not the creator. */
  offeredToUserId: string | null;
};
/** Names only, until both have agreed. */
type ProposedFamily = {
  id: string;
  name: string;
  userId: string;
  firstName: string;
  lastName: string | null;
  iAgreed: boolean;
};
type FamilyPreview = { name: string; creatorFirstName: string; members: number };
/** The age is null for someone who left, or if there is a block. */
type NameAndAge = { firstName: string; lastName: string | null; age: number | null };
type FamilyPerson = NameAndAge & { userId: string; state: "member" | "ended" };
type JoinRequest = NameAndAge & { id: string; iBlockedThem: boolean };
type MyRequest = { id: string; familyName: string; expiresAt: Date };

// Before sign-in. This is no user's ID, so row-level security shows it no user's data.
const SIGNED_OUT = "signed-out";
const DAY_MS = 86_400_000;
const MOST_NOTICES = 100;

const { terms, health_data, family_name_age } = countingVersions();

const notFound = () => new NotFoundException({ error: "not_found" });
/** It may have opened a moment ago, as the other person agreed. */
async function whyNotProposed(tx: Tx, id: string) {
  const [mine] = await tx.$queryRaw<object[]>`SELECT 1 FROM app.my_families() WHERE id = ${id}`;
  return mine ? conflict("already_open") : notFound();
}
const linkNotWorking = () => new NotFoundException({ error: "link_not_working" });
const conflict = (error: string) => new ConflictException({ error });

@Injectable()
export class FamiliesService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
    private readonly links: FamilyLinksService,
  ) {}

  // ─── Families ───────────────────────────────────────────────────────────

  /**
   * The same draft again gets the family that it made, and saves nothing, not even the agreement.
   * 409 `family_ended` if that family is closed or the person is not in it any more.
   */
  createFamily({ name, accept, draftId }: CreateFamilyDto, meta: Meta): Promise<{ id: string }> {
    const draft = Prisma.sql`${draftId ?? null}::uuid`;
    const before = async (tx: Tx) => {
      const id = await call<string | null>(tx, Prisma.sql`app.family_of_draft(${draft})`);
      if (id === "ended") throw conflict("family_ended");
      return id ? { id } : null;
    };
    const create = async (tx: Tx) => {
      // The name was checked, so the only other reason is the limit.
      const id = await call<string | null>(tx, Prisma.sql`app.create_family(${name}, ${draft})`);
      if (!id) throw conflict("too_many_families");
      await this.record(tx, "family.created", id, meta);
      return { id };
    };
    return this.runAgreeing(accept, meta, create, before);
  }

  /** With the offer to take over a family, if there is one for me. */
  listFamilies(userId: string): Promise<(MyFamily & { offerId: string | null })[]> {
    return this.db.read(userId, async (tx) => {
      const families = await myFamilies(tx);
      const offers = await tx.$queryRaw<{ id: string; familyId: string }[]>`
        SELECT * FROM app.my_offers()`;
      const offerFor = new Map(offers.map(({ id, familyId }) => [familyId, id]));
      return families.map((family) => ({ ...family, offerId: offerFor.get(family.id) ?? null }));
    });
  }

  /** The others. Someone alone in their family gets none, and a stranger is refused. */
  familyPeople(id: string, userId: string): Promise<FamilyPerson[]> {
    return this.db.read(userId, async (tx) => {
      if (!(await myFamily(tx, id))) throw notFound();
      return tx.$queryRaw<FamilyPerson[]>`
        SELECT "userId", "firstName", "lastName", age, state FROM app.family_people(${id})`;
    });
  }

  async leaveFamily(id: string, meta: Meta): Promise<void> {
    await this.db.run(meta.userId, async (tx) => {
      if (await isDone(tx, Prisma.sql`app.leave_family(${id})`)) {
        return this.record(tx, "family.left", id, meta);
      }
      throw (await myFamily(tx, id)) ? conflict("creator_must_hand_over") : notFound();
    });
  }

  /** Replaces the link, if there is one, so that they can't come back with it. */
  async removeMember(id: string, person: string, meta: Meta): Promise<void> {
    await this.db.run(meta.userId, async (tx) => {
      const hadLink = await this.links.exists(tx, id);
      if (!(await isDone(tx, Prisma.sql`app.remove_member(${id}, ${person})`))) throw notFound();
      // Not who: the log is shown, and names nobody else.
      await this.record(tx, "family.member_removed", id, meta);
      if (hadLink) await this.makeLink(tx, id, meta);
    });
  }

  async closeFamily(id: string, meta: Meta): Promise<void> {
    await this.db.run(meta.userId, async (tx) => {
      if (!(await isDone(tx, Prisma.sql`app.close_family(${id})`))) throw notFound();
      await this.record(tx, "family.closed", id, meta);
    });
  }

  async offerFamily(id: string, person: string, meta: Meta): Promise<void> {
    await this.db.run(meta.userId, async (tx) => {
      const offered = await call<boolean>(tx, Prisma.sql`app.offer_family(${id}, ${person})`);
      if (!offered) throw notFound();
      await this.record(tx, "family.handover_offered", id, meta);
    });
  }

  /** Harmless if there is none, as after a lost answer. */
  async takeBackOffer(id: string, meta: Meta): Promise<void> {
    await this.db.run(meta.userId, async (tx) => {
      const taken = await call<boolean | null>(tx, Prisma.sql`app.take_back_offer(${id})`);
      if (taken === null) throw notFound();
      if (taken) await this.record(tx, "family.handover_taken_back", id, meta);
    });
  }

  async answerOffer(offerId: string, accept: boolean, meta: Meta): Promise<void> {
    await this.db.run(meta.userId, async (tx) => {
      const open = await call<boolean>(tx, Prisma.sql`app.answer_offer(${offerId}, ${accept})`);
      if (!open) throw notFound();
      const answer = accept ? "family.handover_accepted" : "family.handover_declined";
      await this.record(tx, answer, offerId, meta);
    });
  }

  // ─── Families made from old connections ─────────────────────────────────

  proposedFamilies(userId: string): Promise<ProposedFamily[]> {
    return this.db.read(
      userId,
      (tx) => tx.$queryRaw<ProposedFamily[]>`
        SELECT * FROM app.my_proposed_families(${terms}::text[], ${health_data}::text[],
          ${family_name_age}::text[])`,
    );
  }

  /** `waiting` until the other person agrees too. A refusal saves nothing. */
  agreeToFamily(
    id: string,
    { accept }: AgreeDto,
    meta: Meta,
  ): Promise<{ state: "open" | "waiting" }> {
    return this.runAgreeing(accept, meta, async (tx) => {
      const state = await call<"open" | "waiting" | "full" | null>(
        tx,
        Prisma.sql`app.agree_to_family(${id}, ${terms}::text[], ${health_data}::text[],
          ${family_name_age}::text[])`,
      );
      if (!state) throw await whyNotProposed(tx, id);
      if (state === "full") throw conflict("too_many_families");
      await this.record(tx, "family.proposal_agreed", id, meta);
      return { state };
    });
  }

  async declineProposedFamily(id: string, meta: Meta): Promise<void> {
    await this.db.run(meta.userId, async (tx) => {
      if (!(await isDone(tx, Prisma.sql`app.decline_proposed_family(${id})`))) {
        throw await whyNotProposed(tx, id);
      }
      await this.record(tx, "family.proposal_declined", id, meta);
    });
  }

  // ─── The link ───────────────────────────────────────────────────────────

  createLink(id: string, meta: Meta): Promise<FamilyLink> {
    return this.db.run(meta.userId, (tx) => this.makeLink(tx, id, meta));
  }

  /** Not found, too, for a creator whose family has no link that works. */
  async showLink(id: string, userId: string): Promise<FamilyLink> {
    const link = await this.db.read(userId, (tx) => this.links.current(tx, id));
    if (!link) throw notFound();
    return link;
  }

  async endLink(id: string, meta: Meta): Promise<void> {
    await this.db.run(meta.userId, async (tx) => {
      if (!(await call<boolean>(tx, Prisma.sql`app.end_family_link(${id})`))) throw notFound();
      await this.record(tx, "family.link_ended", id, meta);
    });
  }

  /**
   * What a link opens, for whoever has it. Someone who is signed in and not in the family is
   * also told whether they blocked anyone in it. Nobody is told that they are blocked
   * themselves, and so the warning can be missing: see app.may_warn. Someone who was in the
   * family is told that, as they are only warned about whoever manages it.
   */
  async previewFamily(
    token: string,
    userId?: string,
  ): Promise<FamilyPreview & { someoneYouBlocked?: boolean; wasMember?: boolean }> {
    const hash = sha256(token);
    return this.db.read(userId ?? SIGNED_OUT, async (tx) => {
      const [family] = await tx.$queryRaw<FamilyPreview[]>`
        SELECT * FROM app.preview_family(${hash})`;
      if (!family) throw linkNotWorking();
      if (!userId) return family;
      return {
        ...family,
        someoneYouBlocked: await call<boolean>(tx, Prisma.sql`app.blocked_in(${hash})`),
        wasMember: await call<boolean>(tx, Prisma.sql`app.was_member(${hash})`),
      };
    });
  }

  // ─── Requests to join ───────────────────────────────────────────────────

  /** A refusal saves nothing, not even the agreement. */
  async askToJoin(
    { token, accept }: AskToJoinDto,
    meta: Meta,
  ): Promise<{ state: "waiting"; requestId: string } | { state: "member"; familyId: string }> {
    const { notify, ...answer } = await this.runAgreeing(accept, meta, async (tx) => {
      const hash = sha256(token);
      const waiting = await myRequests(tx);
      const said = await call<string | null>(tx, Prisma.sql`app.ask_to_join(${hash})`);
      switch (said) {
        case null:
          throw linkNotWorking();
        case "declined":
          throw conflict("request_declined");
        case "full":
          throw await noRoom(tx);
        case "member": {
          const familyId = await call<string>(tx, Prisma.sql`app.my_family_of_link(${hash})`);
          return { state: "member" as const, familyId, notify: null };
        }
      }
      // They had asked already.
      if (waiting.some(({ id }) => id === said)) {
        return { state: "waiting" as const, requestId: said, notify: null };
      }
      const notify = await this.recordWithEmail(tx, "family.join_requested", said, meta);
      return { state: "waiting" as const, requestId: said, notify };
    });
    // Not awaited: the request stands, whatever becomes of the email.
    if (notify) void this.email.sendReviewNotice({ to: notify });
    return answer;
  }

  myJoinRequests(userId: string): Promise<MyRequest[]> {
    return this.db.read(userId, myRequests);
  }

  async cancelJoinRequest(requestId: string, meta: Meta): Promise<void> {
    await this.db.run(meta.userId, async (tx) => {
      const open = await call<boolean>(tx, Prisma.sql`app.cancel_join_request(${requestId})`);
      if (!open) throw notFound();
      await this.record(tx, "family.join_cancelled", requestId, meta);
    });
  }

  joinRequests(id: string, userId: string): Promise<JoinRequest[]> {
    return this.db.read(userId, async (tx) => {
      if (!(await myFamily(tx, id))?.isCreator) throw notFound();
      return joinRequests(tx, id);
    });
  }

  /**
   * 409 `request_ended` for any request that does not wait for this family now: it was taken
   * back or answered, the person can't join any more, or it never was one.
   */
  async answerJoinRequest(
    id: string,
    requestId: string,
    approve: boolean,
    meta: Meta,
  ): Promise<void> {
    const { answer, joined } = await this.db.run(meta.userId, async (tx) => {
      if (!(await myFamily(tx, id))?.isCreator) throw notFound();
      const waits = (await joinRequests(tx, id)).some((request) => request.id === requestId);
      const decision = Prisma.sql`app.decide_join_request(${requestId}, ${approve},
        ${terms}::text[], ${health_data}::text[])`;
      const answer = waits ? await call<string | null>(tx, decision) : null;
      let joined: string | null = null;
      if (answer === "approved") {
        joined = await this.recordWithEmail(tx, "family.request_approved", requestId, meta);
      } else if (answer === "declined") {
        await this.record(tx, "family.request_declined", requestId, meta);
      }
      return { answer, joined };
    });
    // Only now: the database may just have ended the request, and that must be saved.
    if (answer === "full") throw conflict("family_full");
    if (answer !== "approved" && answer !== "declined") throw conflict("request_ended");
    if (joined) void this.email.sendJoinedNotice({ to: joined });
  }

  // ─── Notices ────────────────────────────────────────────────────────────

  /** The newest ones, and how many of all have not been seen. */
  listNotices(userId: string) {
    return this.db.read(userId, async (tx) => {
      const notices = await tx.notice.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: MOST_NOTICES,
        select: { id: true, kind: true, familyId: true, createdAt: true, seenAt: true },
      });
      const unseen = await tx.notice.count({ where: { userId, seenAt: null } });
      return { unseen, notices: notices.map((n) => ({ ...n, kind: n.kind as NoticeKind })) };
    });
  }

  async markNoticeSeen(id: string, userId: string): Promise<void> {
    await this.db.run(userId, async (tx) => {
      const mine = { id, userId };
      if ((await tx.notice.count({ where: mine })) === 0) throw notFound();
      await tx.notice.updateMany({
        where: { ...mine, seenAt: null },
        data: { seenAt: new Date() },
      });
    });
  }

  // ─── Shared steps ───────────────────────────────────────────────────────

  /**
   * As UserDbService.run(), for what shows my name and age to others: saves the agreement to
   * that first. Saving it locks my own row more strongly than run() does, so two requests at
   * once would wait for each other there. This takes the stronger lock from the start.
   *
   * `before` can give the answer without anything being saved.
   */
  private async runAgreeing<T>(
    accept: { family_name_age: string },
    meta: Meta,
    fn: (tx: Tx) => Promise<T>,
    before: (tx: Tx) => Promise<T | null> = () => Promise.resolve(null),
  ): Promise<T> {
    const { userId } = meta;
    return this.db.runForAnyAccount(userId, async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
      const state = await accountState(tx, userId);
      if (state !== "ready") throw accountNotReady(state);
      const answer = await before(tx);
      if (answer !== null) return answer;
      requireNewest(accept);
      const version = accept.family_name_age;
      await acceptText(tx, this.audit, { ...meta, kind: "family_name_age", version });
      return fn(tx);
    });
  }

  private async makeLink(tx: Tx, id: string, meta: Meta): Promise<FamilyLink> {
    const link = await this.links.replace(tx, id);
    if (!link) throw notFound();
    await this.record(tx, "family.link_created", id, meta);
    return link;
  }

  /**
   * Records it, and returns who gets an email about it once this is saved. That is null if my
   * last try to email about the same person and family is less than 24 hours old: asking and
   * cancelling in turn, or joining and leaving, must not flood anyone. A person has one request
   * ID for each family, however often they ask. My log keeps when we tried, whether or not
   * the email arrived, and GET /audit leaves that out.
   */
  private async recordWithEmail(
    tx: Tx,
    eventType: "family.join_requested" | "family.request_approved",
    requestId: string,
    meta: Meta,
  ): Promise<string | null> {
    const tried = await tx.auditEntry.count({
      where: {
        actorUserId: meta.userId,
        targetUserId: meta.userId,
        eventType,
        subjectId: requestId,
        createdAt: { gt: new Date(Date.now() - DAY_MS) },
        metadata: { path: ["emailTried"], equals: true },
      },
    });
    const to = tried > 0 ? null : await addressFor(tx, requestId);
    await this.record(tx, eventType, requestId, meta, to ? { emailTried: true } : {});
    return to;
  }

  /** In my own log. The database writes the entries for sharing that a function ended. */
  private async record(
    tx: Tx,
    eventType: AuditEventType,
    subjectId: string,
    { userId, clientIp }: Meta,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    await this.audit.write(
      {
        eventType,
        subjectId,
        actorUserId: userId,
        targetUserId: userId,
        fromState: null,
        toState: null,
        metadata,
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp,
      },
      tx,
    );
  }
}

/** The answer of a function that returns one value. */
async function call<T>(tx: Pick<ReadTx, "$queryRaw">, fn: Prisma.Sql): Promise<T> {
  const [row] = await tx.$queryRaw<{ value: T }[]>`SELECT ${fn} AS value`;
  if (!row) throw new Error("a function returned no row");
  return row.value;
}

/** For those that return the grants they revoked, or NULL if they did nothing. */
const isDone = (tx: Tx, fn: Prisma.Sql) => call<boolean>(tx, Prisma.sql`${fn} IS NOT NULL`);

const myFamilies = (tx: ReadTx) => tx.$queryRaw<MyFamily[]>`SELECT * FROM app.my_families()`;

const myFamily = async (tx: ReadTx, id: string) =>
  (await myFamilies(tx)).find((family) => family.id === id);

const myRequests = (tx: ReadTx) => tx.$queryRaw<MyRequest[]>`SELECT * FROM app.my_join_requests()`;

const joinRequests = (tx: ReadTx, id: string) => tx.$queryRaw<JoinRequest[]>`
  SELECT id, "firstName", "lastName", age, i_blocked_them AS "iBlockedThem"
  FROM app.join_requests(${id})`;

/** Only for the email that is sent once this transaction is saved. */
const addressFor = (tx: Tx, requestId: string) =>
  call<string | null>(tx, Prisma.sql`app.address_for_request(${requestId})`);

/** People may know that they are in too many families themselves. */
const noRoom = async (tx: Tx) =>
  conflict(
    (await myFamilies(tx)).length >= FAMILY_LIMITS.familiesPerPerson
      ? "too_many_families"
      : "family_full",
  );
