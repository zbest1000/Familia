import { MOST_FAMILY_HISTORY } from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { withEndedAnswers } from "../health-records/record-changes";

import { draftsOf, lockOwnProfile, type Meta, toAgeColumns, toEntry, writeChange } from "./shared";

import type { ChangeFamilyHistoryDto, NewFamilyHistoryDto } from "./dto";
import type { HealthAnswers } from "@familia/domain";
import type { Prisma } from "@prisma/client";

/**
 * "I don't know" and "I'd rather not say" are about all relatives while none is listed, and
 * about the others after that. Nobody who said the one has said the other, so with the first
 * entry, and without the last, the question is open again.
 */
async function askAgain(tx: Prisma.TransactionClient, profileId: string): Promise<void> {
  const row = await tx.healthProfile.findUnique({ where: { profileId } });
  const answers = { ...((row?.answers ?? {}) as HealthAnswers) };
  // The database ends the third answer, that there is none, and says so.
  if (!answers.familyHistoryNone || answers.familyHistoryNone.state === "answered") return;
  delete answers.familyHistoryNone;
  await tx.healthProfile.update({ where: { profileId }, data: { answers } });
}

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
      if (draftId) {
        // Saved before, though the form may not know that. What was done since then counts.
        const saved = await tx.familyHistoryEntry.findFirst({ where: { profileId, draftId } });
        if (saved) return toEntry(saved);
        if ((await draftsOf(tx, profileId)).includes(draftId)) {
          throw new ConflictException({ error: "draft_used" });
        }
      }

      const before = await tx.familyHistoryEntry.count({ where: { profileId } });
      if (before >= MOST_FAMILY_HISTORY) {
        throw new ConflictException({ error: "too_many_entries" });
      }
      if (before === 0) await askAgain(tx, profileId);
      const created = await tx.familyHistoryEntry.create({
        data: { ...dto, ...toAgeColumns(ageAtDiagnosis), profileId, draftId: draftId ?? null },
      });
      await writeChange(this.audit, tx, profileId, meta, draftId);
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
      if ((await tx.familyHistoryEntry.count({ where: { profileId } })) === 0) {
        await askAgain(tx, profileId);
      }
      await writeChange(this.audit, tx, profileId, meta);
      return { ok: true };
    });
  }
}
