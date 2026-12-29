import { POLICY_VERSION } from "@familia/consent-engine";
import { DayMetric, daysBefore, HealthApp } from "@familia/domain";
import { ConflictException, Injectable } from "@nestjs/common";

import { todayIn } from "../account/rules";
import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { ownProfileId, type ReqMeta } from "../health-records/record-changes";
import {
  MEASUREMENT_SELECT,
  toColumns,
  toMeasurement,
  toStoredDay,
} from "../measurements/measurement-rows";
import { MOST_MEASUREMENTS } from "../measurements/measurements.service";

import type { BroughtIn, ImportedMeasurement } from "@familia/domain";
import type { Prisma } from "@prisma/client";

export type IngestSample = {
  source: "apple_health" | "google_health_connect" | "fitbit" | "garmin" | "oura" | "manual";
  metric: string;
  value: number;
  unit?: string | null;
  capturedAt: string; // ISO
  day?: string | undefined; // "2026-05-14", for a number that is about a whole day
};

/** What came from a phone. Rows that someone typed stay when that is deleted. */
const FROM_PHONE = { source: { in: [...HealthApp.options] } };
const IMPORTED = { source: "wearable" };
/** How many days, and how many measurements, are shown of what was brought in. */
const SHOWN = 31;

type Tx = Prisma.TransactionClient;
type Row = Prisma.WearableSampleGetPayload<object>;

const sourceOf = ({ source }: { source: string }) => source;
const storedDay = (day: Date) => day.toISOString().slice(0, 10);
const keyOf = (source: string, metric: string, day: string) => `${day} ${source} ${metric}`;

/** Nothing for a metric that the app doesn't know, which only another client could have sent. */
function toDayNumber({ source, metric, value, day }: Row) {
  const app = HealthApp.safeParse(source);
  const known = DayMetric.safeParse(metric);
  if (!app.success || !known.success || !day) return [];
  return [{ source: app.data, metric: known.data, value, day: storedDay(day) }];
}

/**
 * What there is to save: not the numbers for a day that are saved already, and of two for one day
 * only the last. `added` is how many of them don't just replace the number of a day.
 */
async function toSave(tx: Tx, userId: string, samples: IngestSample[]) {
  const forDays = new Map<string, IngestSample>();
  for (const one of samples) {
    if (one.day) forDays.set(keyOf(one.source, one.metric, one.day), one);
  }
  const others = samples.filter(({ day }) => !day);
  if (forDays.size === 0) return { changed: others, added: others.length };
  const days = [...new Set([...forDays.values()].map(({ day }) => day as string))];
  const saved = await tx.wearableSample.findMany({
    where: { userId, day: { in: days.map(toStoredDay) } },
    select: { source: true, metric: true, value: true, unit: true, day: true },
  });
  let replacing = 0;
  for (const { source, metric, value, unit, day } of saved) {
    const key = keyOf(source, metric, storedDay(day as Date));
    const sent = forDays.get(key);
    if (!sent) continue;
    if (sent.value === value && (sent.unit ?? null) === unit) forDays.delete(key);
    else replacing += 1;
  }
  const changed = [...others, ...forDays.values()];
  return { changed, added: changed.length - replacing };
}

@Injectable()
export class WearablesService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Saves numbers. One for a whole day replaces the one for the same day, and nothing happens if
   * it is the same, so the phone can send a day as often as it likes. `count` is what is new or
   * changed. The activity log gets only what is new: today's numbers change all day.
   */
  async ingest(userId: string, samples: IngestSample[], meta: ReqMeta) {
    if (samples.length === 0) return { count: 0 };
    return this.db.run(userId, async (tx) => {
      const { changed, added } = await toSave(tx, userId, samples);
      if (changed.length === 0) return { count: 0 };
      const replaced = changed.flatMap(({ source, metric, day }) =>
        day ? [{ source, metric, day: toStoredDay(day) }] : [],
      );
      if (replaced.length > 0) {
        await tx.wearableSample.deleteMany({ where: { userId, OR: replaced } });
      }
      await tx.wearableSample.createMany({
        data: changed.map((s) => ({
          userId,
          source: s.source,
          metric: s.metric,
          value: s.value,
          unit: s.unit ?? null,
          capturedAt: new Date(s.capturedAt),
          day: s.day ? toStoredDay(s.day) : null,
        })),
        // Two phones may send the same day at once. The first one stays until the next time.
        skipDuplicates: true,
      });
      if (added > 0) {
        await this.#writeAdded(tx, added, Array.from(new Set(changed.map(sourceOf))), meta);
      }
      return { count: changed.length };
    });
  }

  /** The same one is saved once, also after the person corrected it here. */
  async importMeasurements(measurements: ImportedMeasurement[], meta: ReqMeta) {
    const userId = meta.actorUserId;
    return this.db.run(userId, async (tx) => {
      const profileId = await ownProfileId(tx, userId);
      const { count } = await tx.measurement.createMany({
        data: measurements.map(({ id, reading, measuredOn }) => ({
          ...{ userId, profileId, draftId: id, ...IMPORTED },
          ...toColumns(reading),
          measuredOn: toStoredDay(measuredOn),
        })),
        skipDuplicates: true,
      });
      if (count === 0) return { count };
      if ((await tx.measurement.count({ where: { userId } })) > MOST_MEASUREMENTS) {
        throw new ConflictException({ error: "too_many_entries" });
      }
      await this.#writeAdded(tx, count, [IMPORTED.source], meta);
      return { count };
    });
  }

  async imported({ actorUserId: userId, clientIp }: ReqMeta): Promise<BroughtIn> {
    return this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "wearable_samples" }, clientIp, tx);
      const newest = await tx.wearableSample.findMany({
        where: { userId, ...FROM_PHONE, day: { not: null } },
        orderBy: [{ day: "desc" }, { source: "asc" }, { metric: "asc" }],
        take: SHOWN * DayMetric.options.length * HealthApp.options.length,
      });
      const measurements = await tx.measurement.findMany({
        where: { userId, ...IMPORTED },
        orderBy: [{ measuredOn: "desc" }, { createdAt: "desc" }, { id: "asc" }],
        take: SHOWN,
        select: MEASUREMENT_SELECT,
      });
      const all = newest.flatMap(toDayNumber);
      const days = [...new Set(all.map(({ day }) => day))].slice(0, SHOWN);
      return {
        days: all.filter(({ day }) => days.includes(day)),
        measurements: measurements.map(toMeasurement),
      };
    });
  }

  /** Deletes for good all that a phone brought in, also what the person corrected since. */
  async removeImported({ actorUserId: userId, clientIp }: ReqMeta) {
    return this.db.run(userId, async (tx) => {
      const samples = await tx.wearableSample.deleteMany({ where: { userId, ...FROM_PHONE } });
      const measurements = await tx.measurement.deleteMany({ where: { userId, ...IMPORTED } });
      const count = samples.count + measurements.count;
      if (count > 0) {
        await this.audit.write(
          {
            eventType: "record.deleted",
            subjectId: userId,
            actorUserId: userId,
            targetUserId: userId,
            fromState: "saved",
            toState: "removed",
            metadata: { kind: "wearable_import", count },
            policyVersion: POLICY_VERSION,
            requestSource: "api",
            clientIp: clientIp ?? null,
          },
          tx,
        );
      }
      return { count };
    });
  }

  async #writeAdded(tx: Tx, count: number, sources: string[], meta: ReqMeta): Promise<void> {
    const userId = meta.actorUserId;
    await this.audit.write(
      {
        eventType: "record.created",
        subjectId: userId,
        actorUserId: userId,
        targetUserId: userId,
        fromState: null,
        toState: "ingested",
        metadata: { kind: "wearable_sample_batch", count, sources },
        policyVersion: POLICY_VERSION,
        requestSource: "api",
        clientIp: meta.clientIp ?? null,
      },
      tx,
    );
  }

  /** A number for a whole day counts by its day, and not by when the phone sent it. */
  async summary(userId: string, daysBack: number, meta: { clientIp?: string | null }) {
    const since = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000);
    const rows = await this.db.read(userId, async (tx) => {
      await this.audit.writeOwnRead(userId, { kind: "wearable_samples" }, meta.clientIp, tx);
      const { timezone } = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { timezone: true },
      });
      // Today is one of the days.
      const firstDay = toStoredDay(daysBefore(todayIn(timezone), daysBack - 1));
      const found = await tx.wearableSample.findMany({
        where: {
          userId,
          OR: [{ day: { gte: firstDay } }, { day: null, capturedAt: { gte: since } }],
        },
      });
      return found
        .map(({ metric, value, day, capturedAt }) => ({ metric, value, at: day ?? capturedAt }))
        .sort((one, other) => one.at.getTime() - other.at.getTime());
    });

    const byMetric = new Map<
      string,
      { values: number[]; min: number; max: number; sum: number; lastValue: number; lastAt: Date }
    >();
    for (const r of rows) {
      const m = byMetric.get(r.metric);
      if (!m) {
        byMetric.set(r.metric, {
          values: [r.value],
          min: r.value,
          max: r.value,
          sum: r.value,
          lastValue: r.value,
          lastAt: r.at,
        });
      } else {
        m.values.push(r.value);
        if (r.value < m.min) m.min = r.value;
        if (r.value > m.max) m.max = r.value;
        m.sum += r.value;
        if (r.at > m.lastAt) {
          m.lastValue = r.value;
          m.lastAt = r.at;
        }
      }
    }
    return {
      since: since.toISOString(),
      until: new Date().toISOString(),
      sampleCount: rows.length,
      metrics: Object.fromEntries(
        Array.from(byMetric.entries()).map(([metric, agg]) => [
          metric,
          {
            count: agg.values.length,
            min: agg.min,
            max: agg.max,
            avg: Math.round((agg.sum / agg.values.length) * 100) / 100,
            lastValue: agg.lastValue,
            lastAt: agg.lastAt.toISOString(),
          },
        ]),
      ),
    };
  }
}
