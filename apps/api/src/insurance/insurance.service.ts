import {
  endsBeforeStart,
  type InsurancePlan,
  type ListedPlan,
  PLAN_PHOTO_TYPES,
  type PlanSide,
  planTiming,
} from "@familia/domain";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { stripUndef } from "../health-records/partial-change";
import {
  assertSameVersion,
  changedFields,
  nextVersion,
  ownProfileId,
  type ReqMeta,
  saveNew,
  writeRecordEntry,
} from "../health-records/record-changes";
import { StorageService } from "../storage/storage.service";

import {
  encryptMemberId,
  fromStoredDay,
  PLAN_SELECT,
  toListedPlan,
  toPlan,
  toStoredDay,
} from "./plan-rows";

import type { NewPlanDto, UpdatePlanDto } from "./dto";
import type { Prisma } from "@prisma/client";
import type { Readable } from "node:stream";

/** Far more than anyone has, so that a list always fits into one answer. */
export const MOST_PLANS = 50;

type Tx = Prisma.TransactionClient;

/** The person's own insurance plans. Nobody else can see them. */
@Injectable()
export class InsuranceService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  /** The main plan of each type first. Without the member IDs. */
  async list({ actorUserId: userId, clientIp }: ReqMeta): Promise<ListedPlan[]> {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "insurance_plan" }, clientIp, tx);
      const rows = await tx.insurancePlan.findMany({
        where: { userId },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }, { id: "asc" }],
        select: PLAN_SELECT,
      });
      return rows.map(toListedPlan);
    });
  }

  async getById(id: string, { actorUserId: userId, clientIp }: ReqMeta): Promise<InsurancePlan> {
    return this.db.read(userId, async (tx) => {
      const row = await tx.insurancePlan.findFirst({ where: { id, userId }, select: PLAN_SELECT });
      if (!row) throw new NotFoundException();
      const what = { kind: "insurance_plan", subjectId: id } as const;
      await this.audit.writeOwnRead(userId, what, clientIp, tx);
      return toPlan(row);
    });
  }

  /** One side of the card. */
  async photo(
    id: string,
    side: PlanSide,
    { actorUserId: userId, clientIp }: ReqMeta,
  ): Promise<{ stream: Readable; contentType: string }> {
    const photo = await this.db.read(userId, async (tx) => {
      const plan = await tx.insurancePlan.findFirst({
        where: { id, userId },
        select: { frontPhotoId: true, backPhotoId: true },
      });
      const photoId = side === "front" ? plan?.frontPhotoId : plan?.backPhotoId;
      if (!photoId) throw new NotFoundException();
      const document = await tx.vaultDocument.findFirst({
        where: { id: photoId, userId, contentType: { in: [...PLAN_PHOTO_TYPES] } },
        select: { storageKey: true, contentType: true },
      });
      if (!document) throw new NotFoundException();
      // Before it is handed out: no entry, no picture.
      const what = { kind: "insurance_photo", subjectId: id } as const;
      await this.audit.writeOwnRead(userId, what, clientIp, tx);
      return document;
    });
    const { stream } = await this.storage.get(photo.storageKey);
    return { stream, contentType: photo.contentType };
  }

  async create(dto: NewPlanDto, meta: ReqMeta): Promise<InsurancePlan> {
    const { draftId, isPrimary, memberId = null } = dto;
    const userId = meta.actorUserId;
    if (endsBeforeStart({ startsOn: dto.startsOn ?? null, endsOn: dto.endsOn ?? null })) {
      throw new BadRequestException({ error: "ends_before_start" });
    }
    return this.db.run(userId, async (tx) => {
      await lockPlans(tx, userId);
      const isThere = draftId && (await tx.insurancePlan.count({ where: { userId, draftId } })) > 0;
      if (!isThere) {
        await assertOwnPhotos(tx, userId, dto);
        if ((await tx.insurancePlan.count({ where: { userId } })) >= MOST_PLANS) {
          throw new ConflictException({ error: "too_many_entries" });
        }
      }
      // What the form says, as `toPlan` returns it. An encrypted value differs each time, so
      // only the plain one can show whether a repeated form says the same.
      const { type, insurer } = dto;
      const said = {
        ...{ type, insurer, planName: dto.planName ?? null },
        ...{ relationToHolder: dto.relationToHolder ?? null, holderName: dto.holderName ?? null },
        ...{ groupNumber: dto.groupNumber ?? null },
        ...{ rxBin: dto.rxBin ?? null, rxPcn: dto.rxPcn ?? null },
        ...{ memberPhone: dto.memberPhone ?? null, providerPhone: dto.providerPhone ?? null },
        ...{ pharmacyPhone: dto.pharmacyPhone ?? null },
        ...{ deductible: dto.deductible ?? null, outOfPocketMax: dto.outOfPocketMax ?? null },
        ...{ copays: dto.copays ?? null },
        ...{ frontPhotoId: dto.frontPhotoId ?? null, backPhotoId: dto.backPhotoId ?? null },
      };
      const days = { startsOn: dto.startsOn ?? null, endsOn: dto.endsOn ?? null };
      let isNew = false;
      const saved = await saveNew(
        this.audit,
        tx,
        {
          ...{ kind: "insurance_plan", draftId, fields: { ...said, ...days, memberId } },
          add: async (row) => {
            const data = {
              ...{ ...row, ...said, memberIdEnc: encryptMemberId(memberId, row) },
              ...{ startsOn: toStoredDay(days.startsOn), endsOn: toStoredDay(days.endsOn) },
            };
            const added = await tx.insurancePlan.createMany({ data, skipDuplicates: true });
            isNew = added.count === 1;
            return added;
          },
          find: async (where) => {
            const row = await tx.insurancePlan.findFirst({ where, select: PLAN_SELECT });
            return row && toPlan(row);
          },
        },
        meta,
      );
      if (!isNew) return saved;
      await settlePrimary(tx, userId, type, isPrimary ? saved.id : null);
      return this.reload(tx, saved.id);
    });
  }

  async update(id: string, dto: UpdatePlanDto, meta: ReqMeta): Promise<InsurancePlan> {
    const userId = meta.actorUserId;
    return this.db.run(userId, async (tx) => {
      await lockPlans(tx, userId);
      const existing = await tx.insurancePlan.findFirst({
        where: { id, userId },
        select: PLAN_SELECT,
      });
      if (!existing) throw new NotFoundException();
      const before = toPlan(existing);
      assertSameVersion(dto.ifUpdatedAt, { ...existing, originalValues: null }, before);

      const { ifUpdatedAt: _, isPrimary, memberId, startsOn, endsOn, ...plain } = dto;
      const sent = stripUndef({ ...plain, memberId, startsOn, endsOn });
      if (endsBeforeStart({ ...before, ...sent })) {
        throw new BadRequestException({ error: "ends_before_start" });
      }
      await assertOwnPhotos(tx, userId, {
        // One that is there already may stay.
        frontPhotoId: dto.frontPhotoId === before.frontPhotoId ? null : dto.frontPhotoId,
        backPhotoId: dto.backPhotoId === before.backPhotoId ? null : dto.backPhotoId,
      });
      const hasMoved = dto.type !== undefined && dto.type !== before.type;
      await tx.insurancePlan.update({
        where: { id },
        data: {
          ...stripUndef(plain),
          ...stripUndef({
            memberIdEnc: memberId === undefined ? undefined : encryptMemberId(memberId, existing),
            startsOn: toStoredDay(startsOn),
            endsOn: toStoredDay(endsOn),
            // There may be a main plan of the other type.
            isPrimary: hasMoved ? false : undefined,
          }),
          updatedAt: nextVersion(existing),
        },
      });
      if (hasMoved) await settlePrimary(tx, userId, before.type, null);
      // Another one may have to take over from a plan that has ended.
      const hasNewEnd = endsOn !== undefined && endsOn !== before.endsOn;
      if (hasMoved || isPrimary || hasNewEnd) {
        await settlePrimary(tx, userId, dto.type ?? before.type, isPrimary ? id : null);
      }
      const after = await this.reload(tx, id);
      const changed = changedFields(before, { ...after, updatedAt: before.updatedAt });
      // One that couldn't be read was null before too, so only the flag shows that it changed.
      const changedKeys = [
        ...new Set(changed.map((key) => (key === "memberIdUnreadable" ? "memberId" : key))),
      ];
      const record = { kind: "insurance_plan", id, changedKeys } as const;
      await writeRecordEntry(this.audit, tx, "updated", record, meta);
      return after;
    });
  }

  /** For good. The photos stay in the vault. */
  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    const userId = meta.actorUserId;
    return this.db.run(userId, async (tx) => {
      await lockPlans(tx, userId);
      const plan = await tx.insurancePlan.findFirst({
        where: { id, userId },
        select: { type: true },
      });
      if (!plan) throw new NotFoundException();
      await tx.insurancePlan.delete({ where: { id } });
      await settlePrimary(tx, userId, plan.type, null);
      await writeRecordEntry(this.audit, tx, "deleted", { kind: "insurance_plan", id }, meta);
      return { ok: true };
    });
  }

  private async reload(tx: Tx, id: string): Promise<InsurancePlan> {
    return toPlan(await tx.insurancePlan.findUniqueOrThrow({ where: { id }, select: PLAN_SELECT }));
  }
}

/**
 * Another change of this person's plans waits, because one can change which plan of a type is
 * the main one. Nothing else is locked after it.
 */
async function lockPlans(tx: Tx, userId: string): Promise<void> {
  const profileId = await ownProfileId(tx, userId);
  await tx.$queryRaw`SELECT 1 FROM "Profile" WHERE id = ${profileId} FOR NO KEY UPDATE`;
}

const MS_PER_HOUR = 3_600_000;

/**
 * The day where it is earliest on earth, 12 hours behind UTC. We don't know the person's own day,
 * and a plan that has ended by this one has ended everywhere.
 */
const earliestDay = () => new Date(Date.now() - 12 * MS_PER_HOUR).toISOString().slice(0, 10);

/**
 * Makes sure that one plan of this type is the main one: `chosen`, or else the one that is, or
 * else the oldest. Unless they chose it now, one that has ended is it only if all have. Each
 * plan that this changes gets a new version, so that a form that was opened before notices.
 */
async function settlePrimary(
  tx: Tx,
  userId: string,
  type: string,
  chosen: string | null,
): Promise<void> {
  const plans = await tx.insurancePlan.findMany({
    where: { userId, type },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, isPrimary: true, startsOn: true, endsOn: true, updatedAt: true },
  });
  const day = earliestDay();
  const timed = plans.map((plan) => {
    const dates = { startsOn: fromStoredDay(plan.startsOn), endsOn: fromStoredDay(plan.endsOn) };
    return { plan, timing: planTiming(dates, day) };
  });
  const main =
    plans.find(({ id }) => id === chosen) ??
    timed.find(({ plan, timing }) => plan.isPrimary && timing !== "ended")?.plan ??
    timed.find(({ timing }) => timing === "current")?.plan ??
    timed.find(({ timing }) => timing === "notStarted")?.plan ??
    plans.find(({ isPrimary }) => isPrimary) ??
    plans[0];
  const set = (plan: { id: string; updatedAt: Date }, isPrimary: boolean) =>
    tx.insurancePlan.update({
      where: { id: plan.id },
      data: { isPrimary, updatedAt: nextVersion(plan) },
    });
  // First, because the database lets no two be the main one, not even for a moment.
  for (const plan of plans) if (plan.isPrimary && plan !== main) await set(plan, false);
  if (main && !main.isPrimary) await set(main, true);
}

/**
 * Refuses a document that isn't this person's own picture. The database would take any ID of
 * a document: foreign keys look past row-level security.
 */
async function assertOwnPhotos(
  tx: Tx,
  userId: string,
  { frontPhotoId, backPhotoId }: Pick<UpdatePlanDto, "frontPhotoId" | "backPhotoId">,
): Promise<void> {
  const ids = [...new Set([frontPhotoId, backPhotoId].filter((id) => !!id))] as string[];
  if (ids.length === 0) return;
  const found = await tx.vaultDocument.count({
    where: { id: { in: ids }, userId, contentType: { in: [...PLAN_PHOTO_TYPES] } },
  });
  if (found !== ids.length) throw new BadRequestException({ error: "photo_not_found" });
}
