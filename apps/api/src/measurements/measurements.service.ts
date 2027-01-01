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
  deleteRecord,
  lockRecord,
  nextVersion,
  type ReqMeta,
  saveNew,
  writeRecordEntry,
} from "../health-records/record-changes";

import { MEASUREMENT_SELECT, toColumns, toMeasurement, toStoredDay } from "./measurement-rows";

import type { NewMeasurementDto, UpdateMeasurementDto } from "./dto";
import type { Measurement } from "@familia/domain";

/** Two a day for almost seven years. They all come in one answer. */
export const MOST_MEASUREMENTS = 5000;

/** The person's own weights, blood pressures and heart rates. Nobody else can see them. */
@Injectable()
export class MeasurementsService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  /** All of them, the newest day first. */
  async list({ actorUserId: userId, clientIp }: ReqMeta): Promise<Measurement[]> {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "measurement" }, clientIp, tx);
      const rows = await tx.measurement.findMany({
        where: { userId },
        orderBy: [{ measuredOn: "desc" }, { createdAt: "desc" }, { id: "asc" }],
        select: MEASUREMENT_SELECT,
      });
      return rows.map(toMeasurement);
    });
  }

  async getById(id: string, { actorUserId: userId, clientIp }: ReqMeta): Promise<Measurement> {
    return this.db.read(userId, async (tx) => {
      const row = await tx.measurement.findFirst({
        where: { id, userId },
        select: MEASUREMENT_SELECT,
      });
      if (!row) throw new NotFoundException();
      const what = { kind: "measurement", subjectId: id } as const;
      await this.audit.writeOwnRead(userId, what, clientIp, tx);
      return toMeasurement(row);
    });
  }

  async create(dto: NewMeasurementDto, meta: ReqMeta): Promise<Measurement> {
    const { draftId } = dto;
    const userId = meta.actorUserId;
    return this.db.run(userId, async (tx) => {
      const isThere = draftId && (await tx.measurement.count({ where: { userId, draftId } })) > 0;
      if (!isThere && (await tx.measurement.count({ where: { userId } })) >= MOST_MEASUREMENTS) {
        throw new ConflictException({ error: "too_many_entries" });
      }
      const fields = {
        ...toColumns(dto.reading),
        measuredOn: toStoredDay(dto.measuredOn),
        notes: dto.notes ?? null,
      };
      const saved = await saveNew(
        this.audit,
        tx,
        {
          ...{ kind: "measurement", draftId, fields },
          add: (row) =>
            tx.measurement.createMany({ data: { ...row, ...fields }, skipDuplicates: true }),
          find: (where) => tx.measurement.findFirst({ where, select: MEASUREMENT_SELECT }),
        },
        meta,
      );
      return toMeasurement(saved);
    });
  }

  async update(id: string, dto: UpdateMeasurementDto, meta: ReqMeta): Promise<Measurement> {
    const userId = meta.actorUserId;
    return this.db.run(userId, async (tx) => {
      await lockRecord(tx, "measurement", id);
      const existing = await tx.measurement.findFirst({
        where: { id, userId },
        select: MEASUREMENT_SELECT,
      });
      if (!existing) throw new NotFoundException();
      const before = toMeasurement(existing);
      assertSameVersion(dto.ifUpdatedAt, { ...existing, originalValues: null }, before);
      if (dto.reading && dto.reading.kind !== existing.kind) {
        throw new BadRequestException({ error: "other_kind" });
      }
      const data = {
        ...(dto.reading && toColumns(dto.reading)),
        ...(dto.measuredOn && { measuredOn: toStoredDay(dto.measuredOn) }),
        ...stripUndef({ notes: dto.notes }),
      };
      const changedKeys = changedFields(before, toMeasurement({ ...existing, ...data }));
      const updated = await tx.measurement.update({
        where: { id },
        select: MEASUREMENT_SELECT,
        data: {
          ...{ ...data, updatedAt: nextVersion(existing) },
          // Or it would go on as what a clinician wrote.
          ...(existing.source !== "manual" &&
            changedKeys.length > 0 && { changedByUserAt: new Date() }),
        },
      });
      const record = { kind: "measurement", id, changedKeys } as const;
      await writeRecordEntry(this.audit, tx, "updated", record, meta);
      return toMeasurement(updated);
    });
  }

  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return deleteRecord({ db: this.db, audit: this.audit }, "measurement", id, meta);
  }
}
