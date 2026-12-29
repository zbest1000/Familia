import { POLICY_VERSION } from "@familia/consent-engine";
import {
  type EmergencyCandidate,
  type EmergencyCardInput,
  EmergencyChoice,
  type EmergencyToCheck,
  type EmergencyView,
  isFromClinician,
  isSensitive,
  onlyWithCandidates,
  UNCHECKED_SOURCES,
} from "@familia/domain";
import { ConflictException, Injectable } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";

import type { Prisma } from "@prisma/client";

export type Meta = { userId: string; clientIp: string | null };

/**
 * `link_on` and `link_off`: the code. `device`: a copy that opens without signing in. `wallet`:
 * a card for Google Wallet or Apple Wallet.
 */
type Change = "card" | "link_on" | "link_off" | "device" | "wallet";

/** What is on a person's emergency card. app.emergency_card_view() decides how it is shown. */
@Injectable()
export class EmergencyService {
  constructor(
    private readonly userDb: UserDbService,
    private readonly audit: AuditService,
  ) {}

  async card({ userId, clientIp }: Meta) {
    return this.userDb.snapshot(userId, async (tx) => {
      const saved = await tx.emergencyCard.findUnique({ where: { userId } });
      const candidates = await candidatesOf(tx, userId);
      const person = await tx.user.findUnique({
        where: { id: userId },
        select: { bloodType: true },
      });
      const what = { kind: "emergency_card" } as const;
      await this.audit.writeOwnRead(userId, what, clientIp, tx);
      return {
        choice: saved ? EmergencyChoice.parse(saved.choice) : null,
        savedAt: saved?.updatedAt.toISOString() ?? null,
        candidates,
        toCheck: await toCheckOf(tx, userId, saved ? EmergencyChoice.parse(saved.choice) : null),
        bloodType: person?.bloodType ?? null,
        card: await shownOf(tx, userId),
      };
    });
  }

  async preview(choice: EmergencyChoice, userId: string): Promise<{ card: EmergencyView }> {
    return this.userDb.snapshot(userId, async (tx) => {
      requireAll(choice, await candidatesOf(tx, userId));
      const [row] = await tx.$queryRaw<{ card: EmergencyView }[]>`
        SELECT app.emergency_card_view(${userId}, ${JSON.stringify(choice)}::jsonb,
          timezone('UTC', now())::timestamp) AS card`;
      if (!row?.card) throw new Error("no preview");
      return { card: row.card };
    });
  }

  /** 409 `changed_since` if the card, or a record that was chosen, is not as the person saw it. */
  async save({ choice, since }: EmergencyCardInput, meta: Meta) {
    const { userId } = meta;
    return this.userDb.run(userId, async (tx) => {
      requireAll(choice, await candidatesOf(tx, userId));
      const { count } = since
        ? await tx.emergencyCard.updateMany({
            where: { userId, updatedAt: new Date(since) },
            data: { choice },
          })
        : await tx.emergencyCard.createMany({ data: { userId, choice }, skipDuplicates: true });
      if (count === 0) throw changedSince();
      await this.changed("card", meta, tx);
      return { card: await shownOf(tx, userId) };
    });
  }

  /** `hasSensitiveAllergy` is for the person alone, so it is beside the card and never in it. */
  async shown(
    userId: string,
  ): Promise<{ card: EmergencyView | null; hasSensitiveAllergy: boolean }> {
    return this.userDb.snapshot(userId, async (tx) => ({
      card: await shownOf(tx, userId),
      hasSensitiveAllergy: await showsSensitiveAllergy(tx, userId),
    }));
  }

  async keepOnDevice(meta: Meta): Promise<{ card: EmergencyView }> {
    return this.userDb.run(meta.userId, async (tx) => {
      const card = await shownOf(tx, meta.userId);
      if (!card) throw new ConflictException({ error: "no_card" });
      await this.changed("device", meta, tx);
      return { card };
    });
  }

  async changed(
    kind: Change,
    { userId, clientIp }: Meta,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await this.audit.write(
      {
        eventType: "emergency.profile_updated",
        subjectId: userId,
        actorUserId: userId,
        targetUserId: userId,
        fromState: null,
        toState: null,
        metadata: { kind },
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp,
      },
      tx,
    );
  }
}

const changedSince = () => new ConflictException({ error: "changed_since" });

/**
 * Someone else's record, one that is gone, over or not checked, and one that is sensitive
 * without a yes.
 */
function requireAll(choice: EmergencyChoice, candidates: EmergencyCandidate[]): void {
  if (onlyWithCandidates(choice, candidates).items.length < choice.items.length) {
    throw changedSince();
  }
}

/** The card as everyone sees it who opens it. Null if none was saved. */
async function shownOf(
  tx: Pick<ReadTx, "$queryRaw">,
  userId: string,
): Promise<EmergencyView | null> {
  const [row] = await tx.$queryRaw<{ card: EmergencyView }[]>`
    SELECT app.emergency_card_view("userId", choice, greatest("updatedAt", "contentChangedAt"))
      AS card
    FROM "EmergencyCard" WHERE "userId" = ${userId}`;
  return row?.card ?? null;
}

/** Whether one of the allergies on the card is sensitive, which it can be only after a yes. */
async function showsSensitiveAllergy(
  tx: Pick<ReadTx, "emergencyCard" | "allergy" | "medication" | "condition">,
  userId: string,
): Promise<boolean> {
  const saved = await tx.emergencyCard.findUnique({ where: { userId } });
  if (!saved) return false;
  const { items } = EmergencyChoice.parse(saved.choice);
  const chosen = new Set(items.flatMap(({ id, sensitive }) => (sensitive ? [id] : [])));
  const candidates = await candidatesOf(tx, userId);
  return candidates.some((one) => one.kind === "allergy" && one.isSensitive && chosen.has(one.id));
}

const CURRENT = { in: ["active", "unknown", "paused", "in_remission"] };
const NOT_WRONG = { notIn: ["refuted", "entered_in_error"] };

/**
 * How many current records can't be on the card because the person has not checked them, and
 * how many of those they had chosen. So the page can say why something is missing.
 */
async function toCheckOf(
  tx: Pick<ReadTx, "allergy" | "medication" | "condition">,
  userId: string,
  choice: EmergencyChoice | null,
): Promise<EmergencyToCheck> {
  const where = { userId, status: CURRENT, source: { in: [...UNCHECKED_SOURCES] } };
  const notWrong = { ...where, verificationStatus: NOT_WRONG };
  const select = { id: true };
  const rows = [
    ...(await tx.allergy.findMany({ where: notWrong, select })),
    ...(await tx.medication.findMany({ where, select })),
    ...(await tx.condition.findMany({ where: notWrong, select })),
  ];
  const chosen = new Set(choice?.items.map(({ id }) => id));
  return { total: rows.length, chosen: rows.filter(({ id }) => chosen.has(id)).length };
}

/**
 * The records that are current and checked: the same rules as in app.emergency_card_view(), so
 * that nothing can be chosen that would then not be shown.
 */
async function candidatesOf(
  tx: Pick<ReadTx, "allergy" | "medication" | "condition">,
  userId: string,
): Promise<EmergencyCandidate[]> {
  const where = { userId, status: CURRENT, source: { notIn: [...UNCHECKED_SOURCES] } };
  const shared = {
    ...{ id: true, status: true, sensitivity: true, source: true, createdAt: true },
  } as const;
  const allergies = await tx.allergy.findMany({
    where: { ...where, verificationStatus: NOT_WRONG },
    orderBy: [{ allergen: "asc" }, { id: "asc" }],
    select: { ...shared, allergen: true, severity: true },
  });
  const medications = await tx.medication.findMany({
    where,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { ...shared, name: true },
  });
  const conditions = await tx.condition.findMany({
    where: { ...where, verificationStatus: NOT_WRONG },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { ...shared, name: true },
  });
  const one = (
    kind: EmergencyCandidate["kind"],
    name: string,
    severity: string | null,
    row: { id: string; status: string; sensitivity: string; source: string; createdAt: Date },
  ): EmergencyCandidate => ({
    ...{ kind, id: row.id, name, severity, status: row.status },
    isSensitive: isSensitive(row),
    createdAt: row.createdAt.toISOString(),
    ...(isFromClinician(row) && { fromClinician: true as const }),
  });
  return [
    ...allergies.map((row) => one("allergy", row.allergen, row.severity, row)),
    ...medications.map((row) => one("medication", row.name, null, row)),
    ...conditions.map((row) => one("condition", row.name, null, row)),
  ];
}
