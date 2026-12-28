import { Injectable, NotFoundException } from "@nestjs/common";

import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { ConsentService } from "../consent/consent.service";

import { auditedRead } from "./audited-read";
import { NewVisitDto, UpdateVisitDto } from "./dto";
import { NO_CODE, sensitivityToSave, stripUndef } from "./partial-change";
import {
  assertSameVersion,
  changedFields,
  deleteRecord,
  keepOriginals,
  lockRecord,
  nextVersion,
  type ReqMeta,
  saveNew,
  writeRecordEntry,
} from "./record-changes";
import { checkVisitTimes } from "./record-dates";
import {
  ENCOUNTER_SELECT,
  ORIGINALS,
  toEncounter,
  sensitiveLast,
  withOriginals,
} from "./record-rows";
import { offsetOf } from "./stored-date";

@Injectable()
export class VisitsService {
  constructor(
    private readonly db: UserDbService,
    private readonly consent: ConsentService,
    private readonly audit: AuditService,
  ) {}

  async list(targetUserId: string, meta: ReqMeta) {
    return this.readAs(meta, targetUserId, async (tx) => {
      const rows = await tx.encounter.findMany({
        where: { userId: targetUserId },
        orderBy: [{ startTime: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
        select: ENCOUNTER_SELECT,
      });
      return sensitiveLast(rows.map(toEncounter));
    });
  }

  async getById(id: string, meta: ReqMeta) {
    return this.readAs(meta, meta.actorUserId, async (tx) => {
      const row = await tx.encounter.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...ENCOUNTER_SELECT, ...ORIGINALS },
      });
      if (!row) throw new NotFoundException();
      return withOriginals(toEncounter(row), row);
    });
  }

  /** Adds one to the person's own records. */
  async create(dto: NewVisitDto, meta: ReqMeta) {
    checkVisitTimes(dto, Object.keys(dto));
    return this.db.run(meta.actorUserId, async (tx) => {
      const fields = {
        type: dto.type,
        codeSystem: dto.codeSystem ?? null,
        code: dto.code ?? null,
        status: dto.status,
        setting: dto.setting ?? "unknown",
        providerName: dto.providerName ?? null,
        facilityName: dto.facilityName ?? null,
        location: dto.location ?? null,
        ...timesToSave(withAllTimes(dto)),
        reason: dto.reason ?? null,
        notes: dto.notes ?? null,
        sensitivity: dto.sensitivity ?? "standard",
        sensitivityChosen: dto.sensitivity !== undefined,
      };
      const saved = await saveNew(
        this.audit,
        tx,
        {
          kind: "encounter",
          draftId: dto.draftId,
          fields,
          add: (row) =>
            tx.encounter.createMany({ data: { ...row, ...fields }, skipDuplicates: true }),
          find: (where) => tx.encounter.findFirst({ where, select: ENCOUNTER_SELECT }),
        },
        meta,
      );
      return toEncounter(saved);
    });
  }

  async update(id: string, dto: UpdateVisitDto, meta: ReqMeta) {
    return this.db.run(meta.actorUserId, async (tx) => {
      await lockRecord(tx, "encounter", id);
      const existing = await tx.encounter.findFirst({
        where: { id, userId: meta.actorUserId },
        select: { ...ENCOUNTER_SELECT, ...ORIGINALS },
      });
      if (!existing) throw new NotFoundException();
      const before = toEncounter(existing);
      assertSameVersion(dto.ifUpdatedAt, existing, before);

      const data = {
        // The code says more exactly what the type says.
        ...(dto.type !== undefined && dto.type !== existing.type && NO_CODE),
        ...stripUndef({
          type: dto.type,
          codeSystem: dto.codeSystem,
          code: dto.code,
          status: dto.status,
          setting: dto.setting === null ? "unknown" : dto.setting,
          providerName: dto.providerName,
          facilityName: dto.facilityName,
          location: dto.location,
          ...timesToSave(dto),
          reason: dto.reason,
          notes: dto.notes,
          ...sensitivityToSave(dto.sensitivity, existing),
        }),
      };
      const after = toEncounter({ ...existing, ...data });
      const changed = changedFields(before, after);
      checkVisitTimes(after, changed);
      const updated = await tx.encounter.update({
        where: { id },
        select: ENCOUNTER_SELECT,
        data: {
          ...data,
          ...keepOriginals(existing, before, changed),
          updatedAt: nextVersion(existing),
        },
      });

      await writeRecordEntry(
        this.audit,
        tx,
        "updated",
        { kind: "encounter", id, changedKeys: changed },
        meta,
      );
      return toEncounter(updated);
    });
  }

  async remove(id: string, meta: ReqMeta): Promise<{ ok: true }> {
    return deleteRecord({ db: this.db, audit: this.audit }, "encounter", id, meta);
  }

  private readAs<T>(meta: ReqMeta, target: string, read: (tx: ReadTx) => Promise<T>): Promise<T> {
    const args = {
      scope: "encounters" as const,
      actor: meta.actorUserId,
      target,
      ip: meta.clientIp,
    };
    return auditedRead({ db: this.db, consent: this.consent, audit: this.audit }, args, read);
  }
}

/** The times of a new visit, where nothing was left as it is. */
const withAllTimes = (dto: NewVisitDto) => ({
  startTime: dto.startTime ?? null,
  startTimePrecision: dto.startTimePrecision ?? "time",
  endTime: dto.endTime ?? null,
  endTimePrecision: dto.endTimePrecision ?? "time",
});

/** Each time with its offset, which the column for the time can't hold. */
function timesToSave(dto: UpdateVisitDto) {
  const offset = (time: string | null | undefined, precision: string | undefined) =>
    time && precision === "time" ? offsetOf(time) : time === undefined ? undefined : null;
  const moment = (time: string | null | undefined) =>
    time === null || time === undefined ? time : new Date(time);
  return {
    startTime: moment(dto.startTime),
    startTimePrecision: dto.startTimePrecision,
    startOffsetMinutes: offset(dto.startTime, dto.startTimePrecision),
    endTime: moment(dto.endTime),
    endTimePrecision: dto.endTimePrecision,
    endOffsetMinutes: offset(dto.endTime, dto.endTimePrecision),
  };
}
