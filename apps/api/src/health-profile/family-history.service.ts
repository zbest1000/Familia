import { MOST_FAMILY_HISTORY } from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { withEndedAnswers } from "../health-records/record-changes";

import { lockOwnProfile, type Meta, toAgeColumns, toEntry, writeChange } from "./shared";

import type { ChangeFamilyHistoryDto, NewFamilyHistoryDto } from "./dto";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/** Nobody has a form open that was saved this many entries ago. */
const MOST_DRAFTS = 200;

/** Cancers that the person's relatives had. Nobody in their families sees any of it. */
@Injectable()
export class FamilyHistoryService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  /** The database then takes back "none of them had it". */
  async create({ draftId, ageAtDiagnosis, ...dto }: NewFamilyHistoryDto, meta: Meta) {
    return this.db.run(meta.userId, async (tx) => {
      const profileId = await lockOwnProfile(tx, meta.userId);
      const usedDrafts = draftId ? await draftsOf(tx, profileId) : [];
      if (draftId && usedDrafts.includes(draftId)) {
        // Saved before, though the form may not know that. What was done since then counts.
        const saved = await tx.familyHistoryEntry.findFirst({ where: { profileId, draftId } });
        if (!saved) throw new ConflictException({ error: "draft_used" });
        return toEntry(saved);
      }

      if ((await tx.familyHistoryEntry.count({ where: { profileId } })) >= MOST_FAMILY_HISTORY) {
        throw new ConflictException({ error: "too_many_entries" });
      }
      if (draftId) {
        const data = { usedDrafts: [...usedDrafts, draftId].slice(-MOST_DRAFTS) };
        const create = { ...data, profileId };
        await tx.healthProfile.upsert({ where: { profileId }, update: data, create });
      }
      const created = await tx.familyHistoryEntry.create({
        data: { ...dto, ...toAgeColumns(ageAtDiagnosis), profileId, draftId: draftId ?? null },
      });
      await writeChange(this.audit, tx, profileId, meta);
      return withEndedAnswers(tx, toEntry(created));
    });
  }

  async change(id: string, dto: ChangeFamilyHistoryDto, meta: Meta) {
    return this.db.run(meta.userId, async (tx) => {
      const profileId = await lockOwnProfile(tx, meta.userId);
      const before = await tx.familyHistoryEntry.findFirst({ where: { id, profileId } });
      if (!before) throw new NotFoundException();
      const { ageAtDiagnosis, ...rest } = dto;
      const changed = Object.entries({
        ...rest,
        ...(ageAtDiagnosis !== undefined && toAgeColumns(ageAtDiagnosis)),
      }).filter(([field, value]) => value !== undefined && value !== Reflect.get(before, field));
      if (changed.length === 0) return toEntry(before);
      await writeChange(this.audit, tx, profileId, meta);
      const data = Object.fromEntries(changed);
      return toEntry(await tx.familyHistoryEntry.update({ where: { id }, data }));
    });
  }

  async remove(id: string, meta: Meta): Promise<{ ok: true }> {
    return this.db.run(meta.userId, async (tx) => {
      const profileId = await lockOwnProfile(tx, meta.userId);
      const { count } = await tx.familyHistoryEntry.deleteMany({ where: { id, profileId } });
      if (count === 0) throw new NotFoundException();
      await writeChange(this.audit, tx, profileId, meta);
      return { ok: true };
    });
  }
}

/**
 * The forms that were saved. Each is remembered when it is saved and not when its entry is
 * deleted, so this doesn't say that anything was.
 */
async function draftsOf(tx: Tx, profileId: string): Promise<string[]> {
  const row = await tx.healthProfile.findUnique({
    where: { profileId },
    select: { usedDrafts: true },
  });
  return row?.usedDrafts ?? [];
}
