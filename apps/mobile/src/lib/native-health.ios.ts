// Apple Health. It never tells an app that the person said no: then it looks as if there is
// nothing. So `allowed` says only which kinds the person was asked about.

import {
  AuthorizationRequestStatus,
  CategoryValueSleepAnalysis,
  getRequestStatusForAuthorization,
  isHealthDataAvailableAsync,
  queryCategorySamples,
  queryCorrelationSamplesWithAnchor,
  queryQuantitySamplesWithAnchor,
  queryStatisticsCollectionForQuantity,
  requestAuthorization,
  type ObjectTypeIdentifier,
} from "@kingstinct/react-native-healthkit";
import { Linking } from "react-native";

import {
  dayOf,
  type DaySpan,
  daysToRead,
  lowAndHigh,
  measuredSince,
  minutesWithin,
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
  type NewNumbers,
} from "./health-source";
import { errand } from "./lock/away";

/* eslint-disable no-secrets/no-secrets -- the names that Apple gave them */
const STEPS = "HKQuantityTypeIdentifierStepCount";
const SLEEP = "HKCategoryTypeIdentifierSleepAnalysis";
const HEART_RATE = "HKQuantityTypeIdentifierHeartRate";
const OXYGEN = "HKQuantityTypeIdentifierOxygenSaturation";
const WEIGHT = "HKQuantityTypeIdentifierBodyMass";
const SYSTOLIC = "HKQuantityTypeIdentifierBloodPressureSystolic";
const DIASTOLIC = "HKQuantityTypeIdentifierBloodPressureDiastolic";
const PRESSURE = "HKCorrelationTypeIdentifierBloodPressure";
/* eslint-enable no-secrets/no-secrets */

const IDENTIFIERS: Record<HealthType, ObjectTypeIdentifier[]> = {
  steps: [STEPS],
  sleep: [SLEEP],
  heart_rate: [HEART_RATE],
  oxygen: [OXYGEN],
  weight: [WEIGHT],
  blood_pressure: [SYSTOLIC, DIASTOLIC],
};

/** Only to read. */
// eslint-disable-next-line security/detect-object-injection -- one of our own names
const toRead = (type: HealthType) => ({ toRead: IDENTIFIERS[type] });

const NOT_ASLEEP: number[] = [CategoryValueSleepAnalysis.inBed, CategoryValueSleepAnalysis.awake];
const MMHG_IN_KPA = 7.50062;
const LB_IN_KG = 1 / 0.45359237;

/** The phone's own numbers for each day, which count a step once if a watch saw it too. */
async function daysOf(
  type: "steps" | "heart_rate" | "oxygen",
  days: DaySpan[],
): Promise<DayValue[]> {
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return [];
  const filter = { date: { startDate: first.start, endDate: last.end } };
  if (type === "steps") {
    const found = await queryStatisticsCollectionForQuantity(
      STEPS,
      ["cumulativeSum"],
      first.start,
      { day: 1 },
      { filter, unit: "count" },
    );
    return found.flatMap(({ startDate, sumQuantity }) =>
      startDate ? stepsOf(dayOf(startDate), sumQuantity?.quantity) : [],
    );
  }
  const isOxygen = type === "oxygen";
  const found = await queryStatisticsCollectionForQuantity(
    isOxygen ? OXYGEN : HEART_RATE,
    ["discreteMin", "discreteMax"],
    first.start,
    { day: 1 },
    { filter, unit: isOxygen ? "%" : "count/min" },
  );
  // Apple keeps 97 % as 0.97.
  const times = isOxygen ? 100 : 1;
  return found.flatMap(({ startDate, minimumQuantity, maximumQuantity }) =>
    startDate
      ? lowAndHigh(
          isOxygen ? "spo2" : "heart_rate",
          dayOf(startDate),
          (minimumQuantity?.quantity ?? 0) * times,
          (maximumQuantity?.quantity ?? 0) * times,
        )
      : [],
  );
}

async function nights(days: DaySpan[]): Promise<DayValue[]> {
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return [];
  const filter = { date: { startDate: first.start, endDate: last.end } };
  const found = await queryCategorySamples(SLEEP, { limit: 0, filter });
  const asleep = found
    .filter(({ value }) => !NOT_ASLEEP.includes(value))
    .map(({ startDate, endDate }) => ({ start: startDate, end: endDate }));
  return days.flatMap((span) => sleepOf(span.day, minutesWithin(span, asleep)));
}

const inMmHg = ({ quantity, unit }: { quantity: number; unit: string }) =>
  unit === "kPa" ? quantity * MMHG_IN_KPA : quantity;

async function read(
  type: HealthType,
  { last, now, weightUnit }: Parameters<HealthSource["read"]>[1],
): Promise<NewNumbers> {
  if (type === "sleep")
    return { days: await nights(daysToRead(last, now, true)), measurements: [] };
  if (type !== "weight" && type !== "blood_pressure") {
    return { days: await daysOf(type, daysToRead(last, now)), measurements: [] };
  }

  // With the mark from the last time Apple gives only what is new since then.
  const options = {
    limit: 0,
    filter: { date: { startDate: measuredSince(last, now) } },
    ...(last?.anchor && { anchor: last.anchor }),
  };
  if (type === "weight") {
    const found = await queryQuantitySamplesWithAnchor(WEIGHT, { ...options, unit: "kg" });
    const measurements = found.samples.map(({ uuid, startDate, quantity }) =>
      weightOf(uuid, startDate, weightUnit, { kg: quantity, lb: quantity * LB_IN_KG }),
    );
    return { days: [], measurements, anchor: found.newAnchor };
  }
  const found = await queryCorrelationSamplesWithAnchor(PRESSURE, options);
  const measurements = found.correlations.flatMap(({ uuid, startDate, objects }) => {
    const numberOf = (identifier: string) => {
      for (const one of objects) {
        if ("quantityType" in one && one.quantityType === identifier) return inMmHg(one);
      }
      return null;
    };
    const [systolic, diastolic] = [numberOf(SYSTOLIC), numberOf(DIASTOLIC)];
    // They may have allowed only one of the two.
    return systolic && diastolic ? [pressureOf(uuid, startDate, systolic, diastolic)] : [];
  });
  return { days: [], measurements, anchor: found.newAnchor };
}

export const nativeHealth: HealthSource = {
  app: "apple_health",
  tellsRefusal: false,
  find: async () => ((await isHealthDataAvailableAsync()) ? "ready" : "missing"),
  async allowed() {
    // Reading a kind that nobody was asked about closes the app.
    const asked = await Promise.all(
      HEALTH_TYPES.map(async (type) => {
        const status = await getRequestStatusForAuthorization(toRead(type));
        return status === AuthorizationRequestStatus.unnecessary ? [type] : [];
      }),
    );
    return asked.flat();
  },
  ask: (type) => errand(() => requestAuthorization(toRead(type))),
  read,
  open: async () => void (await Linking.openURL("x-apple-health://")),
};
