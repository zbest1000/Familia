import { createHash } from "node:crypto";

import { POLICY_VERSION } from "@familia/consent-engine";
import { t } from "@familia/copy";
import {
  containsGeneticLanguage,
  type MessageVariantKey,
  selectMessageVariant,
  variantMayContainGeneticLanguage,
} from "@familia/state-machines";
import {
  BadRequestException,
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
import type { AuditEventType, RelationshipClass, RelationshipType } from "@familia/domain";
import type { Prisma } from "@prisma/client";
import type { Queue } from "bullmq";

/** What app.received_alerts() tells a recipient. Never who sent it, or how they are related. */
type ReceivedAlert = {
  alertId: string;
  type: string;
  topic: string;
  disclosureMode: string;
  sentAt: Date | null;
  renderedMessage: string;
  state: string;
  openedAt: Date | null;
  acknowledgedAt: Date | null;
};

type ReqMeta = { actorUserId: string; clientIp?: string | null };

@Injectable()
export class AlertsService {
  private readonly log = new Logger("AlertsService");

  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    @Inject(NOTIFIER_QUEUE_TOKEN) private readonly notifier: Queue,
  ) {}

  async send(dto: CreateAlertDto, meta: ReqMeta) {
    const { created, contentHash, rendered, skipped, senderName } = await this.db.run(
      meta.actorUserId,
      async (tx) => {
        const { rendered, skipped, senderName } = await this.planRecipients(tx, dto, meta);

        const contentHash = createHash("sha256")
          .update(
            JSON.stringify({
              type: dto.type,
              topic: dto.topic,
              recipients: rendered.map((r) => ({
                rid: r.rid,
                key: r.variantKey,
                hash: createHash("sha256").update(r.text).digest("hex"),
              })),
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
              state: "delivered",
              deliveredAt: new Date(),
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

        // Per-recipient deliver audits.
        for (const r of rendered) {
          await this.audit.write(
            {
              eventType: "alert.delivered",
              subjectId: created.id,
              actorUserId: meta.actorUserId,
              targetUserId: r.rid,
              fromState: "queued",
              toState: "delivered",
              metadata: { relationshipClass: r.relationshipClass },
              policyVersion: POLICY_VERSION,
              requestSource: "api",
              clientIp: meta.clientIp ?? null,
            },
            tx,
          );
        }
        return { created, contentHash, rendered, skipped, senderName };
      },
    );

    // Zero-content push notifications. The alert is already in each inbox.
    await Promise.all(
      rendered.map((r) =>
        enqueueSaved(
          this.notifier,
          {
            name: "alert.delivered",
            data: {
              channel: "push",
              recipientUserId: r.rid,
              copyKey: "push.alertReceived",
              copyVars: { sender: senderName ?? SOMEONE },
            },
            jobId: `alert:${created.id}:${r.rid}`,
          },
          this.log,
        ),
      ),
    );

    return {
      id: created.id,
      state: created.state,
      sentAt: created.sentAt?.toISOString() ?? null,
      contentHash,
      // Not the words that each one gets: see variantFor().
      recipients: rendered.map((r) => ({ recipientUserId: r.rid })),
      skipped,
    };
  }

  async listSent(meta: ReqMeta) {
    return this.db.run(meta.actorUserId, (tx) =>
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

  async inbox(meta: ReqMeta) {
    return this.db.run(
      meta.actorUserId,
      (tx) => tx.$queryRaw<ReceivedAlert[]>`SELECT * FROM app.received_alerts(50)`,
    );
  }

  // Looks up relationships, chooses message variant per recipient, renders text,
  // runs the genetic-language guard. Throws if no recipients are deliverable.
  private async planRecipients(tx: Prisma.TransactionClient, dto: CreateAlertDto, meta: ReqMeta) {
    const filteredRecipientIds = Array.from(
      new Set(dto.recipientUserIds.filter((id) => id !== meta.actorUserId)),
    );
    if (filteredRecipientIds.length === 0) {
      throw new ForbiddenException("alert needs at least one recipient that is not yourself");
    }

    const sender = await tx.user.findUnique({
      where: { id: meta.actorUserId },
      select: { firstName: true, lastName: true },
    });
    const names = [sender?.firstName, sender?.lastName].flatMap((name) => name?.trim() || []);
    if (dto.disclosureMode !== "identified" && names.some((name) => isIn(dto.topic, name))) {
      throw new BadRequestException(t("en", "alert.nameInTopic"));
    }
    const senderName = dto.disclosureMode === "identified" ? names.join(" ") || SOMEONE : null;

    const relationships = await tx.familyRelationship.findMany({
      where: {
        userId: meta.actorUserId,
        relatedUserId: { in: filteredRecipientIds },
      },
    });
    const relMap = new Map(relationships.map((r) => [r.relatedUserId!, r]));
    const agreed = await tx.$queryRaw<{ id: string }[]>`
      SELECT * FROM app.agreed_blood_relatives() AS id`;
    const byBlood = new Set(agreed.map((row) => row.id));

    const recipientPlans = filteredRecipientIds.map((rid) => {
      const rel = relMap.get(rid);
      if (!rel) return { rid, error: "no_relationship" as const };
      if (rel.doNotAlert) return { rid, error: "muted" as const };
      const type = rel.type as RelationshipType;
      const cls = relationshipClassFor(type, byBlood.has(rid));
      return {
        rid,
        relationshipClass: cls,
        variantKey: variantFor(dto, cls),
        senderLabel:
          dto.disclosureMode === "relationship_only" ? `Your ${whatIAmTo(type)}` : SOMEONE,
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
      return { ...plan, text: textFrom(senderName ?? plan.senderLabel) };
    });

    return { rendered, skipped, senderName };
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

/** For a sender who has no name, or does not give it. */
const SOMEONE = "A family member";

/** Whether `name` is a word of `text`, or several. */
function isIn(text: string, name: string): boolean {
  const words = (value: string) =>
    ` ${value
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
      .join(" ")} `;
  return words(name).trim() !== "" && words(text).includes(words(name));
}

/**
 * The words of an alert must not give away what the recipient does not know:
 *
 * - who an alert is from, if it does not say. Then everyone gets the same words, as
 *   some are for a spouse, a child or someone related by blood.
 * - what the sender said about being related by blood. Unless both said yes, or both
 *   know that they are not, as with a step-parent, an alert about a risk that can run
 *   in families gets neutral words, whatever either of them said.
 *
 * For the same reason the sender is not told which words were used: they would show
 * what the recipient said.
 */
function variantFor(
  { type, disclosureMode }: CreateAlertDto,
  cls: RelationshipClass,
): MessageVariantKey {
  const hidden = disclosureMode === "anonymous" || disclosureMode === "partial";
  const unclear = type === "hereditary_risk" && !KNOWN_FOR_HEREDITARY.has(cls);
  if (type !== "emergency" && (hidden || unclear)) return "alert.generalFamily";
  return selectMessageVariant(type, cls);
}

const KNOWN_FOR_HEREDITARY = new Set<RelationshipClass>([
  "biological_genetic",
  "non_biological_support",
  "spouse_partner",
]);

const NOT_BY_BLOOD: readonly RelationshipType[] = [
  "adoptive_parent",
  "adopted_child",
  "step_parent",
  "step_child",
  "foster_parent",
  "foster_child",
];

/** `type`: what the recipient is to the sender. `byBlood`: both people said so. */
function relationshipClassFor(type: RelationshipType, byBlood: boolean): RelationshipClass {
  if (type === "spouse" || type === "partner") return "spouse_partner";
  if (type === "caregiver" || type === "guardian") return "caregiver";
  if (NOT_BY_BLOOD.includes(type)) return "non_biological_support";
  if (byBlood) return "biological_genetic";
  return "general_family";
}

/** For "Your child": what the sender is to someone who is `type` to them. */
function whatIAmTo(type: RelationshipType): string {
  switch (inverseRelationship(type)) {
    case "sibling":
    case "half_sibling":
      return "sibling";
    case "parent":
    case "adoptive_parent":
    case "step_parent":
    case "foster_parent":
      return "parent";
    case "child":
    case "adopted_child":
    case "step_child":
    case "foster_child":
      return "child";
    case "spouse":
      return "spouse";
    case "partner":
      return "partner";
    default:
      return "family member";
  }
}
