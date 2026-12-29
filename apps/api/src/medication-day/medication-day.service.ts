import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { POLICY_VERSION } from "@familia/consent-engine";
import {
  type ComingDoses,
  type DayDose,
  type DayMedication,
  dayOfDose,
  dayOfDoses,
  type DayRefill,
  type DoseHistory,
  type DoseMedication,
  DoseSchedule,
  doseDaysBetween,
  dosesOnDay,
  doseTimeAt,
  estimateRefill,
  firstOpenDoseDay,
  isTakenNow,
  type MedicationDay,
  RefillInput,
  type SavedMark,
  scheduleVersion,
  shiftDoseDay,
} from "@familia/domain";
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";

import { isTimeZone } from "../account/rules";
import { AuditService } from "../audit/audit.service";
import { type ReadTx, UserDbService } from "../common/user-db.service";
import { lockRecord } from "../health-records/record-changes";
import { MEDICATION_SELECT, sensitiveLast, toMedication } from "../health-records/record-rows";

import { endSchedule, knownZone } from "./schedules";

import type { ComingQuery, DoseTimesDto, MarkDto, RefillDto } from "./dto";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;
export type Meta = { userId: string; clientIp?: string | null };
type Zone = { timeZone?: string | undefined };

/** How many days with doses a page of the history has. */
const DAYS_ON_A_PAGE = 7;
/** How many days are read at once to find them. */
const DAYS_AT_ONCE = 28;

export const WITH_DOSES = {
  ...MEDICATION_SELECT,
  schedules: { orderBy: { startedAt: "asc" } },
  refill: true,
} satisfies Prisma.MedicationSelect;
type Row = Prisma.MedicationGetPayload<{ select: typeof WITH_DOSES }>;

@Injectable()
export class MedicationDayService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  /** What there is to take today, and all that the person takes now. */
  async today(zone: Zone, meta: Meta): Promise<MedicationDay> {
    return this.db.snapshot(meta.userId, async (tx) => {
      await this.wasRead(tx, meta);
      const now = await nowThere(tx, zone, meta);
      const today = dayOfDose(now);
      const medications = await medicationsOf(tx, meta);
      const counted = medications.flatMap(({ row: { refill } }) =>
        refill ? [dayOfDose(doseTimeAt(refill.countedAt, refill.timeZone))] : [],
      );
      const marks = await marksIn(tx, meta, [today, ...counted].sort()[0] ?? today, today);
      const doses = inOrder(medications.flatMap((one) => one.dosesOn(today, marks, today)));
      const isShown = ({ row }: Medication) =>
        isTakenNow(row.status) || doses.some(({ medicationId }) => medicationId === row.id);
      return {
        now,
        doses,
        medications: medications.filter(isShown).map((one) => forDay(one, marks, now)),
      };
    });
  }

  /** The last days with doses, up to `until`. */
  async history({ until, ...zone }: Zone & { until?: string | undefined }, meta: Meta) {
    return this.db.snapshot(meta.userId, async (tx): Promise<DoseHistory> => {
      await this.wasRead(tx, meta);
      const now = await nowThere(tx, zone, meta);
      const today = dayOfDose(now);
      const medications = await medicationsOf(tx, meta);
      const first = await firstDay(tx, medications, meta);
      const days: DoseHistory["days"] = [];
      let day = until && until < today ? until : today;
      while (first && day >= first && days.length < DAYS_ON_A_PAGE) {
        const from = shiftDoseDay(day, 1 - DAYS_AT_ONCE);
        const marks = await marksIn(tx, meta, from, day);
        for (; day >= from && days.length < DAYS_ON_A_PAGE; day = shiftDoseDay(day, -1)) {
          const that = day;
          const doses = inOrder(medications.flatMap((one) => one.dosesOn(that, marks, today)));
          if (doses.length > 0) days.push({ day, doses });
        }
      }
      const shown = new Set(days.flatMap(({ doses }) => doses.map((dose) => dose.medicationId)));
      return {
        now,
        days,
        medications: medications.filter(({ row }) => shown.has(row.id)).map(nameOf),
        olderUntil: first && day >= first ? day : null,
      };
    });
  }

  /** The doses with a time from yesterday on, without a name. */
  async coming({ days, ...zone }: ComingQuery, userId: string): Promise<ComingDoses> {
    return this.db.snapshot(userId, async (tx) => {
      const now = await nowThere(tx, zone, { userId });
      const today = dayOfDose(now);
      const all = Array.from({ length: days + 1 }, (_, n) => shiftDoseDay(today, n - 1));
      const [first = today, last = today] = [all.at(0), all.at(-1)];
      const medications = await medicationsOf(tx, { userId });
      const marks = await marksIn(tx, { userId }, first, last);
      const openFrom = firstOpenDoseDay(now);
      const doses = all.flatMap((day) =>
        medications.flatMap((one) => one.dosesOn(day, marks, openFrom)),
      );
      return {
        now,
        hasTimes: medications.some(hasTimesNow),
        doses: inOrder(doses.filter(({ asNeeded }) => !asNeeded)).map(
          ({ medicationId, at, state }) => ({ medicationId, at, state }),
        ),
      };
    });
  }

  /** Taken or skipped. Marked again, it says the last one. */
  async mark(dto: MarkDto, meta: Meta): Promise<{ id: string }> {
    return this.db.run(meta.userId, async (tx) => {
      const medication = await lockMedication(tx, dto.medicationId, meta);
      const now = await nowThere(tx, dto, meta);
      const { medicationId } = dto;
      const { userId } = meta;
      const markedAt = new Date();
      if ("draftId" in dto) {
        const { draftId } = dto;
        const id = randomUUID();
        const { count } = await tx.doseMark.createMany({
          data: { id, userId, medicationId, draftId, markedAt, at: now, state: "taken" },
          skipDuplicates: true,
        });
        if (count === 1) await this.wasChanged(tx, "created", "dose_mark", id, meta);
        const where = { userId, draftId };
        return tx.doseMark.findFirstOrThrow({ where, select: { id: true } });
      }

      const { dueAt, state } = dto;
      const saved = await tx.doseMark.findFirst({ where: { userId, medicationId, dueAt } });
      if (saved) {
        if (saved.state === state) return { id: saved.id };
        // It is no longer what a late action saved, so the undo of that one leaves it alone.
        const data = { state, markedAt, actionId: null };
        await tx.doseMark.update({ where: { id: saved.id }, data });
        await this.wasChanged(tx, "updated", "dose_mark", saved.id, meta);
        return { id: saved.id };
      }
      const day = dayOfDose(dueAt);
      // One of later today can be taken early. Nobody has taken one of tomorrow.
      if (day > dayOfDose(now) || !medication.dueOn(day).includes(dueAt)) {
        throw new UnprocessableEntityException({ error: "no_such_dose" });
      }
      const id = randomUUID();
      await tx.doseMark.create({
        data: { id, userId, medicationId, dueAt, at: dueAt, state, markedAt },
      });
      await this.wasChanged(tx, "created", "dose_mark", id, meta);
      return { id };
    });
  }

  async undo(id: string, meta: Meta): Promise<{ ok: true }> {
    return this.db.run(meta.userId, async (tx) => {
      const { count } = await tx.doseMark.deleteMany({ where: { id, userId: meta.userId } });
      if (count === 0) throw new NotFoundException();
      await this.wasChanged(tx, "deleted", "dose_mark", id, meta);
      return { ok: true };
    });
  }

  /** New times for the doses to come. Those of the past stay as they were. */
  async setDoseTimes(
    { medicationId, schedule, timeZone }: DoseTimesDto,
    meta: Meta,
  ): Promise<{ ok: true }> {
    const { userId } = meta;
    return this.db.run(userId, async (tx) => {
      const { row } = await lockMedication(tx, medicationId, meta);
      const open = row.schedules.find(({ endedAt }) => endedAt === null);
      if (schedule && !isTakenNow(row.status)) {
        throw new ConflictException({ error: "not_taken_now" });
      }
      // Also when the same is sent again because the answer got lost.
      if (isDeepStrictEqual(open?.schedule ?? null, schedule)) return { ok: true };

      const startedAt = new Date();
      const zone = await zoneOf(tx, { timeZone }, meta);
      const isFirst = row.schedules.every((one) => one === open);
      let wholeFirstDay = isFirst && !open;
      if (open) {
        const today = dayOfDose(doseTimeAt(startedAt, zone));
        const began = dayOfDose(doseTimeAt(open.startedAt, open.timeZone));
        const isUsed = await tx.doseMark.count({ where: { userId, medicationId } });
        // A slip that they correct on the same day leaves no doses behind.
        if (isFirst && began === today && !isUsed) {
          await tx.medicationSchedule.delete({ where: { id: open.id } });
          wholeFirstDay = true;
        } else {
          await endSchedule(tx, medicationId, { endedAt: startedAt, endedTimeZone: zone });
        }
      }
      if (schedule) {
        await tx.medicationSchedule.create({
          data: { userId, medicationId, schedule, startedAt, wholeFirstDay, timeZone: zone },
        });
      }
      await this.wasChanged(tx, "updated", "dose_times", medicationId, meta);
      return { ok: true };
    });
  }

  async setRefill(
    { medicationId, refill, timeZone }: RefillDto,
    meta: Meta,
  ): Promise<{ ok: true }> {
    const { userId } = meta;
    return this.db.run(userId, async (tx) => {
      const { row } = await lockMedication(tx, medicationId, meta);
      if (!refill) {
        if (!row.refill) return { ok: true };
        await tx.medicationRefill.delete({ where: { medicationId } });
      } else {
        const zone = await zoneOf(tx, { timeZone }, meta);
        const data = { refill, countedAt: new Date(), timeZone: zone };
        await (row.refill
          ? tx.medicationRefill.update({ where: { medicationId }, data })
          : tx.medicationRefill.create({ data: { ...data, userId, medicationId } }));
      }
      await this.wasChanged(tx, "updated", "refill", medicationId, meta);
      return { ok: true };
    });
  }

  private wasRead(tx: ReadTx, { userId, clientIp }: Meta): Promise<void> {
    return this.audit.writeOwnRead(userId, { kind: "medication_day" }, clientIp, tx);
  }

  /** Never what was marked, or when it was due: the audit trail is permanent. */
  wasChanged(
    tx: Tx,
    what: "created" | "updated" | "deleted",
    kind: "dose_mark" | "dose_times" | "refill",
    subjectId: string,
    { userId, clientIp }: Meta,
  ): Promise<void> {
    return this.audit.write(
      {
        eventType: `record.${what}`,
        subjectId,
        actorUserId: userId,
        targetUserId: userId,
        fromState: what === "created" ? null : "saved",
        toState: what === "deleted" ? "removed" : "saved",
        metadata: { kind },
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp: clientIp ?? null,
      },
      tx,
    );
  }
}

type Medication = ReturnType<typeof medicationOf>;

/** A medication with the schedules that held for it. */
export function medicationOf(row: Row) {
  const versions = row.schedules.map(({ schedule, endedTimeZone, ...held }) =>
    scheduleVersion({
      ...held,
      schedule: DoseSchedule.parse(schedule),
      // The database copies that of the account, which nobody checked there.
      endedTimeZone: endedTimeZone && isTimeZone(endedTimeZone) ? endedTimeZone : null,
    }),
  );
  const taken = toMedication(row);
  const dueOn = (day: string) => dosesOnDay(versions, taken, day);
  return {
    row,
    versions,
    taken,
    dueOn,
    dosesOn: (day: string, marks: Marks, today: string): DayDose[] => {
      const ofDay = (marks.get(row.id) ?? []).filter(({ at }) => dayOfDose(at) === day);
      return dayOfDoses(row.id, dueOn(day), ofDay, today);
    },
  };
}

/** By name, but the sensitive ones last: see "Records" in the README. */
async function medicationsOf(tx: ReadTx, { userId }: Meta): Promise<Medication[]> {
  const rows = await tx.medication.findMany({
    where: { userId },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: WITH_DOSES,
  });
  const all = new Map(rows.map((row) => [row.id, medicationOf(row)]));
  return sensitiveLast([...all.values()].map(({ taken }) => taken)).flatMap(
    ({ id }) => all.get(id) ?? [],
  );
}

/** Two changes of one medication wait for each other, also with one on its own page. */
async function lockMedication(tx: Tx, id: string, { userId }: Meta): Promise<Medication> {
  await lockRecord(tx, "medication", id);
  const row = await tx.medication.findFirst({ where: { id, userId }, select: WITH_DOSES });
  if (!row) throw new NotFoundException();
  return medicationOf(row);
}

/** By the medication that they are about. */
type Marks = Map<string, SavedMark[]>;

/** Those of all days from `first` to `last`. */
async function marksIn(tx: ReadTx, { userId }: Meta, first: string, last: string): Promise<Marks> {
  const rows = await tx.doseMark.findMany({
    where: { userId, at: { gte: first, lt: shiftDoseDay(last, 1) } },
  });
  const marks: Marks = new Map();
  for (const { medicationId, state, ...row } of rows) {
    const mark = { ...row, state: state as SavedMark["state"] };
    marks.set(medicationId, [...(marks.get(medicationId) ?? []), mark]);
  }
  return marks;
}

/** The first day that can have a dose, or null if there is none. */
async function firstDay(
  tx: ReadTx,
  medications: Medication[],
  { userId }: Meta,
): Promise<string | null> {
  const { _min } = await tx.doseMark.aggregate({ where: { userId }, _min: { at: true } });
  const starts = medications.flatMap(({ versions }) => versions.map(({ from }) => from));
  const [first] = [...starts, ...(_min.at ? [_min.at] : [])].sort();
  return first ? dayOfDose(first) : null;
}

const hasTimesNow = ({ row }: Medication): boolean =>
  isTakenNow(row.status) &&
  row.schedules.some(
    ({ endedAt, schedule }) =>
      endedAt === null && DoseSchedule.parse(schedule).kind !== "as_needed",
  );

/** All medications together, by the time and then as they are listed. */
const inOrder = (doses: DayDose[]): DayDose[] =>
  doses.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

const nameOf = ({ taken }: Medication): DoseMedication => {
  const { id, name, sensitivity, createdAt } = taken;
  return { id, name, sensitivity, createdAt };
};

function forDay(medication: Medication, marks: Marks, now: string): DayMedication {
  const { row } = medication;
  const last = row.schedules.at(-1);
  const schedule = last && DoseSchedule.parse(last.schedule);
  const { doseText, doseValue, doseUnit, route } = row;
  return {
    ...nameOf(medication),
    ...{ doseText, doseValue, doseUnit, route },
    isCurrent: isTakenNow(row.status),
    schedule: (last?.endedAt === null && schedule) || null,
    lastSchedule: (last?.endedAt && schedule) || null,
    refill: refillOf(medication, marks.get(row.id) ?? [], now),
  };
}

function refillOf(
  { row, versions, taken }: Medication,
  marks: SavedMark[],
  now: string,
): DayRefill | null {
  if (!row.refill) return null;
  const { countedAt, timeZone } = row.refill;
  const refill = RefillInput.parse(row.refill.refill);
  const { on, left } =
    refill.kind === "date"
      ? { on: refill.on, left: null }
      : estimateRefill({ ...refill, countedAt, timeZone }, versions, taken, marks, now);
  const daysLeft = on === null ? null : doseDaysBetween(dayOfDose(now), on);
  return { ...refill, refillOn: on, daysLeft, left };
}

/** Where the person is: what the browser says, or else what their account says. */
async function zoneOf(tx: ReadTx | Tx, { timeZone }: Zone, { userId }: Meta): Promise<string> {
  return (await knownZone(tx, { userId, timeZone })) ?? "UTC";
}

export const nowThere = async (tx: ReadTx | Tx, zone: Zone, meta: Meta): Promise<string> =>
  doseTimeAt(new Date(), await zoneOf(tx, zone, meta));
