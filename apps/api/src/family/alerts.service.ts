import { createHash } from "node:crypto";

import { POLICY_VERSION } from "@familia/consent-engine";
import { countingVersions, t } from "@familia/copy";
import { ALERT_LIMITS, withoutHiddenCharacters } from "@familia/domain";
import {
  containsGeneticLanguage,
  type MessageVariantKey,
  selectMessageVariant,
  variantMayContainGeneticLanguage,
} from "@familia/state-machines";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Inject,
  Logger,
} from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { enqueueSaved } from "../notifier/enqueue";
import { NOTIFIER_QUEUE_TOKEN } from "../notifier/notifier.tokens";

import { inverseRelationship } from "./family.service";

import type { CreateAlertDto } from "./dto";
import type { AuditEventType, RelationshipAnswer, RelationshipClass } from "@familia/domain";
import type { Prisma } from "@prisma/client";
import type { Queue } from "bullmq";

/**
 * What app.received_alerts() tells a recipient. Never who sent it, how they are
 * related, or that it was about a risk that can run in families: with other words
 * than those for that, it would show that someone did not say they are related by blood.
 */
type ReceivedAlert = {
  alertId: string;
  type: "emergency" | "update";
  topic: string;
  disclosureMode: string;
  sentAt: Date | null;
  renderedMessage: string;
  state: string;
  openedAt: Date | null;
  acknowledgedAt: Date | null;
};

/** Someone the sender can alert. Only `userId` is for the sender to know. */
type Recipient = {
  userId: string;
  /** What each of the two says that the other one is. */
  type: RelationshipAnswer | null;
  theirType: RelationshipAnswer | null;
  /** Both said that they are related by blood. */
  byBlood: boolean;
  /** They get no alerts from the sender. */
  muted: boolean;
};

type Skipped = { rid: string; error: "no_relationship" };

/** What the sender gets, also if they send the same draft again. */
type Sent = {
  id: string;
  state: string;
  sentAt: string | null;
  recipients: { recipientUserId: string }[];
  skipped: Skipped[];
  /** It was sent by an earlier request with the same draft, and this one sent nothing. */
  repeated: boolean;
};

const HOUR_MS = 3_600_000;

type ReqMeta = { actorUserId: string; clientIp?: string | null };

@Injectable()
export class AlertsService {
  private readonly log = new Logger("AlertsService");

  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    @Inject(NOTIFIER_QUEUE_TOKEN) private readonly notifier: Queue,
  ) {}

  /**
   * The same draft again gets the first answer with `repeated`, whatever has happened since, and
   * changes nothing. 409 `too_many_alerts` says when the sender can send this one, and to whom not yet.
   */
  async send(dto: CreateAlertDto, meta: ReqMeta): Promise<Sent> {
    const { sent, toNotify } = await this.db.run(
      meta.actorUserId,
      async (tx): Promise<{ sent: Sent; toNotify: { id: string }[] }> => {
        // One at a time for each sender, so that several at once count each other. First, as
        // locks on two people come after it.
        await tx.$executeRaw`SELECT app.lock_my_alerts()`;
        const before = await sentBefore(tx, dto, meta.actorUserId);
        if (before) return { sent: before, toNotify: [] };

        const { rendered, skipped } = await this.planRecipients(tx, dto, meta);
        await refuseTooMany(
          tx,
          dto.type,
          rendered.map((r) => r.rid),
        );

        // Of what the sender wrote. Not of the words that each one gets: the sender
        // can read this row, and would learn what the recipient said about blood.
        const contentHash = createHash("sha256")
          .update(
            JSON.stringify({
              type: dto.type,
              topic: dto.topic,
              recipients: rendered.map((r) => r.rid),
            }),
          )
          .digest("hex");

        const created = await tx.alert.create({
          data: {
            senderUserId: meta.actorUserId,
            type: dto.type,
            topic: dto.topic,
            personalNote: dto.personalNote ?? null,
            disclosureMode: dto.disclosureMode,
            draftId: dto.draftId ?? null,
            state: "sent",
            contentHash,
            approvedAt: new Date(),
            sentAt: new Date(),
          },
        });
        for (const r of rendered) {
          await tx.alertRecipient.create({
            data: {
              alertId: created.id,
              recipientUserId: r.rid,
              relationshipClass: r.relationshipClass,
              messageVariantKey: r.variantKey,
              renderedMessage: r.text,
              renderedMessageHash: createHash("sha256").update(r.text).digest("hex"),
              // Also if they muted the sender, who can read this and must not find out.
              state: "delivered",
              deliveredAt: new Date(),
              muted: r.muted,
            },
          });
        }

        // Audit transitions (drafting → previewing → queued → sent).
        const transitions: Array<{
          from: string | null;
          to: string;
          evt: AuditEventType;
        }> = [
          { from: null, to: "drafting", evt: "alert.created" },
          { from: "drafting", to: "previewing", evt: "alert.previewed" },
          { from: "previewing", to: "queued", evt: "alert.approved" },
          { from: "queued", to: "sent", evt: "alert.sent" },
        ];
        for (const tr of transitions) {
          await this.audit.write(
            {
              eventType: tr.evt,
              subjectId: created.id,
              actorUserId: meta.actorUserId,
              targetUserId: meta.actorUserId,
              fromState: tr.from,
              toState: tr.to,
              metadata: { recipientCount: rendered.length, skipped: skipped.length },
              policyVersion: POLICY_VERSION,
              requestSource: "api",
              clientIp: meta.clientIp ?? null,
            },
            tx,
          );
        }

        // In the log of each recipient, who would learn of a muted alert there.
        for (const r of rendered.filter(({ muted }) => !muted)) {
          await this.audit.write(
            {
              eventType: "alert.delivered",
              subjectId: created.id,
              actorUserId: meta.actorUserId,
              targetUserId: r.rid,
              fromState: "queued",
              toState: "delivered",
              metadata: {},
              policyVersion: POLICY_VERSION,
              requestSource: "api",
              clientIp: meta.clientIp ?? null,
            },
            tx,
          );
        }
        const { terms, health_data } = countingVersions();
        const toNotify = await tx.$queryRaw<{ id: string }[]>`
        SELECT * FROM app.ready_recipients(
          ${created.id}, ${terms}::text[], ${health_data}::text[]) AS id`;
        // Not the words that each one gets: see relationshipClassFor().
        const sent = answerFor(
          created,
          rendered.map((r) => r.rid),
          skipped,
          false,
        );
        return { sent, toNotify };
      },
    );

    // Zero-content push notifications. The alert is already in each inbox. Not who sent
    // it either: Redis is outside of the database and its access rules.
    //
    // None for someone whose account is not ready, or who muted the sender. The sender must
    // not learn that, so the answer below has them like the others, and it does not wait for
    // the queue: with nobody to notify it would come sooner. enqueueSaved never throws.
    for (const { id } of toNotify) {
      void enqueueSaved(
        this.notifier,
        {
          name: "alert.delivered",
          data: {
            channel: "push",
            recipientUserId: id,
            copyKey: "push.alertReceived",
          },
          jobId: `alert:${sent.id}:${id}`,
        },
        this.log,
      );
    }

    return sent;
  }

  /** Not when someone read an alert after a block: only they see that (`readUnseenAt`). */
  async listSent(meta: ReqMeta) {
    return this.db.read(meta.actorUserId, (tx) =>
      tx.alert.findMany({
        where: { senderUserId: meta.actorUserId },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          type: true,
          topic: true,
          state: true,
          disclosureMode: true,
          sentAt: true,
          createdAt: true,
          recipients: {
            select: {
              recipientUserId: true,
              state: true,
              openedAt: true,
              acknowledgedAt: true,
            },
          },
        },
      }),
    );
  }

  /** The newest from each sender, so that nobody can push out what someone else sent. */
  async inbox(meta: ReqMeta) {
    return this.db.read(
      meta.actorUserId,
      (tx) => tx.$queryRaw<ReceivedAlert[]>`
        SELECT * FROM app.received_alerts(${ALERT_LIMITS.shownFromEach}::int)`,
    );
  }

  /**
   * How many alerts of the inbox this person has not marked as read, and whether one of them is
   * urgent. Nothing else about them, because it is asked for on every page.
   */
  async unread(meta: ReqMeta): Promise<{ unread: number; urgent: boolean }> {
    return this.db.read(meta.actorUserId, async (tx) => {
      // From the inbox itself, so that the two never differ.
      const [found] = await tx.$queryRaw<{ unread: number; urgent: boolean }[]>`
        SELECT count(*)::int AS unread, coalesce(bool_or(type = 'emergency'), false) AS urgent
        FROM app.received_alerts(${ALERT_LIMITS.shownFromEach}::int)
        WHERE state <> 'acknowledged'`;
      return found ?? { unread: 0, urgent: false };
    });
  }

  // Looks up relationships, chooses message variant per recipient, renders text,
  // runs the genetic-language guard. Throws if no recipients are deliverable.
  private async planRecipients(tx: Prisma.TransactionClient, dto: CreateAlertDto, meta: ReqMeta) {
    const filteredRecipientIds = othersIn(dto, meta.actorUserId);
    if (filteredRecipientIds.length === 0) {
      throw new ForbiddenException("alert needs at least one recipient that is not yourself");
    }

    const sender = await tx.user.findUnique({
      where: { id: meta.actorUserId },
      select: { firstName: true, lastName: true },
    });
    const names = [sender?.firstName, sender?.lastName].flatMap((name) => name?.trim() || []);
    // Our words come after the name, and one from before the rule for names could turn them round.
    const senderName = withoutHiddenCharacters(names.join(" ")) || "A family member";

    // Someone may be removing the sender at this moment. Wait for that, and make them wait
    // for this, or the database would refuse the alert after we said it can be sent.
    // Everyone takes several locks in the same order, so that no two wait for each other.
    await tx.$executeRaw`
      SELECT app.lock_two_people(${meta.actorUserId}, other)
      FROM (
        SELECT other FROM unnest(${filteredRecipientIds}::text[]) AS other
        ORDER BY least(other, ${meta.actorUserId}), greatest(other, ${meta.actorUserId})
        OFFSET 0
      ) AS recipients`;

    // Whoever shares a family with the sender, without a block. Everyone else gets the same
    // answer, whatever the reason.
    const people = await tx.$queryRaw<Recipient[]>`SELECT * FROM app.alert_recipients()`;
    const connected = new Map(people.map((person) => [person.userId, person]));

    const recipientPlans = filteredRecipientIds.map((rid) => {
      const person = connected.get(rid);
      if (!person) return { rid, error: "no_relationship" as const };
      const type = agreedType(person);
      const cls = relationshipClassFor(dto, type, person.byBlood);
      return {
        rid,
        muted: person.muted,
        relationshipClass: cls,
        variantKey: selectMessageVariant(dto.type, cls),
      };
    });

    const ok = recipientPlans.filter(
      (p): p is Extract<typeof p, { variantKey: MessageVariantKey }> => "variantKey" in p,
    );
    const skipped = recipientPlans.filter(
      (p): p is Extract<typeof p, { error: string }> => "error" in p,
    );

    if (ok.length === 0) {
      throw new ForbiddenException(
        `no deliverable recipients (skipped: ${skipped.map((s) => `${s.rid}:${s.error}`).join(", ")})`,
      );
    }

    const rendered = ok.map((plan) => {
      const textFrom = (from: string) =>
        t("en", plan.variantKey, { sender: from, marker: dto.topic, parentRel: "parent" });
      if (
        plan.relationshipClass !== "biological_genetic" &&
        !variantMayContainGeneticLanguage(plan.variantKey) &&
        // Our words only: people can be called Lynch.
        containsGeneticLanguage(textFrom(""))
      ) {
        throw new Error(
          `internal: rendered alert variant '${plan.variantKey}' for non-biological recipient contains genetic language`,
        );
      }
      return { ...plan, text: textFrom(senderName) };
    });

    return { rendered, skipped };
  }

  async acknowledge(alertId: string, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      const [result] = await tx.$queryRaw<{ previous: string | null }[]>`
        SELECT app.acknowledge_alert(${alertId}) AS previous`;
      if (!result?.previous) throw new NotFoundException();
      await this.audit.write(
        {
          eventType: "alert.acknowledged",
          subjectId: alertId,
          actorUserId: meta.actorUserId,
          targetUserId: meta.actorUserId,
          fromState: result.previous,
          toState: "acknowledged",
          metadata: {},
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

// ─── helpers ─────────────────────────────────────────────────────────────

/** Everyone an alert is meant for, once each. */
const othersIn = ({ recipientUserIds }: CreateAlertDto, me: string): string[] => [
  ...new Set(recipientUserIds.filter((id) => id !== me)),
];

const answerFor = (
  alert: { id: string; state: string; sentAt: Date | null },
  recipientIds: string[],
  skipped: Skipped[],
  repeated: boolean,
): Sent => ({
  id: alert.id,
  state: alert.state,
  sentAt: alert.sentAt?.toISOString() ?? null,
  recipients: recipientIds.map((recipientUserId) => ({ recipientUserId })),
  skipped,
  repeated,
});

/** What became of this draft, if it was sent. */
async function sentBefore(
  tx: Prisma.TransactionClient,
  dto: CreateAlertDto,
  me: string,
): Promise<Sent | null> {
  if (!dto.draftId) return null;
  const alert = await tx.alert.findFirst({
    where: { senderUserId: me, draftId: dto.draftId },
    include: { recipients: { select: { recipientUserId: true } } },
  });
  if (!alert) return null;
  const got = new Set(alert.recipients.map(({ recipientUserId }) => recipientUserId));
  const chosen = othersIn(dto, me);
  // In the order of the first answer, and also those who are not in this request.
  const inOrder = [...new Set([...chosen.filter((id) => got.has(id)), ...got])];
  const skipped = chosen
    .filter((rid) => !got.has(rid))
    .map((rid) => ({ rid, error: "no_relationship" as const }));
  return answerFor(alert, inOrder, skipped, true);
}

function tooManyFor(full: string[], chosen: string[]) {
  if (full.length === 0) return "alert.tooMany";
  // Without them nobody would be left.
  return full.length === chosen.length ? "alert.tooManyToAll" : "alert.tooManyTo";
}

/** The database counts, also what recipients never see because they muted the sender. */
async function refuseTooMany(
  tx: Prisma.TransactionClient,
  type: CreateAlertDto["type"],
  recipientIds: string[],
): Promise<void> {
  const [limit] = await tx.$queryRaw<{ nextAt: Date; userIds: string[] }[]>`
    SELECT * FROM app.alert_limit(${type === "emergency"}, ${recipientIds}::text[])`;
  if (!limit) return;
  const hours = Math.max(1, Math.ceil((limit.nextAt.getTime() - Date.now()) / HOUR_MS));
  const when = t("en", hours === 1 ? "alert.when.hour" : "alert.when.hours", { hours });
  throw new ConflictException({
    error: "too_many_alerts",
    message: t("en", tooManyFor(limit.userIds, recipientIds), { when }),
    nextAt: limit.nextAt.toISOString(),
    recipientUserIds: limit.userIds,
  });
}

/**
 * What the recipient is to the sender, if both said the same. Otherwise an alert must not
 * name it: one of them may not agree, or not know what the other said.
 */
function agreedType({ type, theirType }: Recipient): RelationshipAnswer | null {
  if (!type || type === "not_sure" || type === "not_said" || type === "custom") return null;
  return theirType === inverseRelationship(type) ? type : null;
}

/**
 * Decides the words of an alert. `type`: what the recipient is to the sender, if agreed.
 * `byBlood`: both people said that they are related by blood.
 *
 * The words must not give away what the sender said about being related by blood. So
 * `byBlood` counts only for a risk that can run in families, and there before everything
 * else. Without it, such an alert gets the words of any other update.
 *
 * For the same reason the sender is not told which words were used: they would show
 * what the recipient said.
 */
function relationshipClassFor(
  { type: kind }: CreateAlertDto,
  type: RelationshipAnswer | null,
  byBlood: boolean,
): RelationshipClass {
  if (kind === "hereditary_risk" && byBlood) return "biological_genetic";
  if (type === "spouse" || type === "partner") return "spouse_partner";
  if (type === "caregiver" || type === "guardian") return "caregiver";
  return "general_family";
}
