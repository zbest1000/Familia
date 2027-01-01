// Health Connect. It asks for each kind by itself, tells what is allowed, and lets apps read only
// what is at most 30 days older than the first permission.

import { Linking } from "react-native";
import {
  aggregateRecord,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
} from "react-native-health-connect";

import {
  type DaySpan,
  dayOf,
  daysToRead,
  lowAndHigh,
  measuredSince,
  pressureOf,
  sleepOf,
  stepsOf,
  weightOf,
} from "./health-days";
import {
  HEALTH_TYPES,
  type DayValue,
  type HealthSource,
  type HealthType,
  type Last,
  type NewNumbers,
} from "./health-source";
import { errand } from "./lock/away";

const RECORDS = {
  steps: "Steps",
  sleep: "SleepSession",
  heart_rate: "HeartRate",
  oxygen: "OxygenSaturation",
  weight: "Weight",
  blood_pressure: "BloodPressure",
} as const satisfies Record<HealthType, string>;

/** Where Google Play has Health Connect. Its own words for it: it goes on to set it up there. */
const GET_IT =
  // eslint-disable-next-line no-secrets/no-secrets -- an address
  "market://details?id=com.google.android.apps.healthdata&url=healthconnect%3A%2F%2Fonboarding";

async function find(): ReturnType<HealthSource["find"]> {
  const status = await getSdkStatus();
  if (status === SdkAvailabilityStatus.SDK_AVAILABLE) return "ready";
  return status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED
    ? "needs_update"
    : "missing";
}

type Granted = Awaited<ReturnType<typeof requestPermission>>;
const typesOf = (granted: Granted): HealthType[] =>
  HEALTH_TYPES.filter((type) =>
    granted.some(
      // eslint-disable-next-line security/detect-object-injection -- one of our own names
      (one) => one.accessType === "read" && one.recordType === RECORDS[type],
    ),
  );

const between = (start: Date, end: Date) => ({
  operator: "between" as const,
  startTime: start.toISOString(),
  endTime: end.toISOString(),
});

/** The phone's own sum for a day, which counts a step once if a watch saw it too. */
async function dayFrom(
  type: "steps" | "sleep" | "heart_rate",
  { day, start, end }: DaySpan,
): Promise<DayValue[]> {
  const timeRangeFilter = between(start, end);
  if (type === "steps") {
    const { COUNT_TOTAL } = await aggregateRecord({ recordType: "Steps", timeRangeFilter });
    return stepsOf(day, COUNT_TOTAL);
  }
  if (type === "sleep") {
    const slept = await aggregateRecord({ recordType: "SleepSession", timeRangeFilter });
    return sleepOf(day, slept.SLEEP_DURATION_TOTAL / 60);
  }
  const { BPM_MIN, BPM_MAX } = await aggregateRecord({ recordType: "HeartRate", timeRangeFilter });
  return lowAndHigh("heart_rate", day, BPM_MIN, BPM_MAX);
}

async function readAll<T extends "OxygenSaturation" | "Weight" | "BloodPressure">(
  recordType: T,
  start: Date,
  end: Date,
) {
  const timeRangeFilter = between(start, end);
  const all: Awaited<ReturnType<typeof readRecords<T>>>["records"] = [];
  let pageToken: string | undefined;
  do {
    const page = await readRecords(recordType, {
      timeRangeFilter,
      pageSize: 1000,
      ...(pageToken && { pageToken }),
    });
    all.push(...page.records);
    ({ pageToken } = page);
  } while (pageToken);
  return all;
}

async function oxygenOf(days: DaySpan[]): Promise<DayValue[]> {
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return [];
  const ofDay = new Map<string, { low: number; high: number }>();
  for (const { time, percentage } of await readAll("OxygenSaturation", first.start, last.end)) {
    const day = dayOf(new Date(time));
    const { low, high } = ofDay.get(day) ?? { low: percentage, high: percentage };
    ofDay.set(day, { low: Math.min(low, percentage), high: Math.max(high, percentage) });
  }
  return [...ofDay].flatMap(([day, { low, high }]) => lowAndHigh("spo2", day, low, high));
}

/** Those that came to Health Connect since then, so that one removed here doesn't come back. */
async function newOnes<T extends "Weight" | "BloodPressure">(
  recordType: T,
  last: Last | null,
  now: Date,
) {
  const all = await readAll(recordType, measuredSince(last, now), now);
  const since = last ? Date.parse(last.at) : 0;
  return all.flatMap((record) => {
    const { id, lastModifiedTime } = record.metadata ?? {};
    if (!id || Date.parse(lastModifiedTime ?? "") < since) return [];
    return [{ record, id, time: new Date(record.time) }];
  });
}

async function read(
  type: HealthType,
  { last, now, weightUnit }: Parameters<HealthSource["read"]>[1],
): Promise<NewNumbers> {
  await initialize();
  if (type === "weight") {
    const found = await newOnes("Weight", last, now);
    const measurements = found.map(({ record: { weight }, id, time }) =>
      weightOf(id, time, weightUnit, { kg: weight.inKilograms, lb: weight.inPounds }),
    );
    return { days: [], measurements };
  }
  if (type === "blood_pressure") {
    const found = await newOnes("BloodPressure", last, now);
    const measurements = found.map(({ record: { systolic, diastolic }, id, time }) =>
      pressureOf(id, time, systolic.inMillimetersOfMercury, diastolic.inMillimetersOfMercury),
    );
    return { days: [], measurements };
  }
  const spans = daysToRead(last, now, type === "sleep");
  if (type === "oxygen") return { days: await oxygenOf(spans), measurements: [] };
  const days: DayValue[] = [];
  // One after the other: Health Connect refuses an app that asks for too much at once.
  for (const span of spans) days.push(...(await dayFrom(type, span)));
  return { days, measurements: [] };
}

export const nativeHealth: HealthSource = {
  app: "google_health_connect",
  tellsRefusal: true,
  find,
  async allowed() {
    await initialize();
    return typesOf(await getGrantedPermissions());
  },
  async ask(type) {
    await initialize();
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    const recordType = RECORDS[type];
    const granted = await errand(() => requestPermission([{ accessType: "read", recordType }]));
    return typesOf(granted).includes(type);
  },
  read,
  async open() {
    if ((await find()) === "ready") openHealthConnectSettings();
    else await Linking.openURL(GET_IT);
  },
};
