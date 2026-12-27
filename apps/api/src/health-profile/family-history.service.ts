import { MOST_FAMILY_HISTORY } from "@familia/domain";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";

import { lockOwnProfile, type Meta, toAgeColumns, toEntry, writeEntry } from "./shared";

import type { ChangeFamilyHistoryDto, NewFamilyHistoryDto } from "./dto";
import type { Prisma } from "@prisma/client";

const KIND = "family_history";

/** Cancers that the person's relatives had. Nobody in their families sees any of it. */
@Injectable()
export class FamilyHistoryService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  /** The database then takes back "none of them had it". */
  async create({ draftId, ...dto }: NewFamilyHistoryDto, meta: Meta) {
    return this.db.run(meta.userId, async (tx) => {
      const profileId = await lockOwnProfile(tx, meta.userId);
      // Saved before, though the form may not know that. It has what they want saved.
      const before =
        draftId && (await tx.familyHistoryEntry.findFirst({ where: { profileId, draftId } }));
      if (before) return this.save(tx, before.id, dto, meta);

      if ((await tx.familyHistoryEntry.count({ where: { profileId } })) >= MOST_FAMILY_HISTORY) {
        throw new ConflictException({ error: "too_many_entries" });
      }
      const { ageAtDiagnosis, ...rest } = dto;
      const created = await tx.familyHistoryEntry.create({
        data: { ...rest, ...toAgeColumns(ageAtDiagnosis), profileId, draftId: draftId ?? null },
      });
      await writeEntry(this.audit, tx, "created", { kind: KIND, id: created.id }, meta);
      return toEntry(created);
    });
  }

  async change(id: string, dto: ChangeFamilyHistoryDto, meta: Meta) {
    return this.db.run(meta.userId, async (tx) => {
      await lockOwnProfile(tx, meta.userId);
      return this.save(tx, id, dto, meta);
    });
  }

  async remove(id: string, meta: Meta): Promise<{ ok: true }> {
    return this.db.run(meta.userId, async (tx) => {
      const profileId = await lockOwnProfile(tx, meta.userId);
      const { count } = await tx.familyHistoryEntry.deleteMany({ where: { id, profileId } });
      if (count === 0) throw new NotFoundException();
      await writeEntry(this.audit, tx, "deleted", { kind: KIND, id }, meta);
      return { ok: true };
    });
  }

  private async save(
    tx: Prisma.TransactionClient,
    id: string,
    { ageAtDiagnosis, ...rest }: ChangeFamilyHistoryDto,
    meta: Meta,
  ) {
    const before = await tx.familyHistoryEntry.findFirst({
      where: { id, profile: { ownerUserId: meta.userId } },
    });
    if (!before) throw new NotFoundException();
    const changed = Object.entries({
      ...rest,
      ...(ageAtDiagnosis !== undefined && toAgeColumns(ageAtDiagnosis)),
    }).filter(([field, value]) => value !== undefined && value !== Reflect.get(before, field));
    if (changed.length === 0) return toEntry(before);
    await writeEntry(this.audit, tx, "updated", { kind: KIND, id }, meta);
    const data = Object.fromEntries(changed);
    return toEntry(await tx.familyHistoryEntry.update({ where: { id }, data }));
  }
}
