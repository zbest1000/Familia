/* eslint-disable no-secrets/no-secrets -- the names that Apple gave its kinds */
// What the app asks of Health Connect and of Apple Health, with stand-ins for their two libraries.

import { Linking } from "react-native";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { nativeHealth as android } from "../src/lib/native-health.android";
import { nativeHealth as iphone } from "../src/lib/native-health.ios";

const { connect, healthkit } = vi.hoisted(() => ({
  connect: {
    aggregateRecord: vi.fn(),
    getGrantedPermissions: vi.fn(),
    getSdkStatus: vi.fn(),
    initialize: vi.fn(),
    openHealthConnectSettings: vi.fn(),
    readRecords: vi.fn(),
    requestPermission: vi.fn(),
    SdkAvailabilityStatus: {
      SDK_UNAVAILABLE: 1,
      SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2,
      SDK_AVAILABLE: 3,
    },
  },
  healthkit: {
    getRequestStatusForAuthorization: vi.fn(),
    isHealthDataAvailableAsync: vi.fn(),
    queryCategorySamples: vi.fn(),
    queryCorrelationSamplesWithAnchor: vi.fn(),
    queryQuantitySamplesWithAnchor: vi.fn(),
    queryStatisticsCollectionForQuantity: vi.fn(),
    requestAuthorization: vi.fn(),
    AuthorizationRequestStatus: { unknown: 0, shouldRequest: 1, unnecessary: 2 },
    CategoryValueSleepAnalysis: { inBed: 0, awake: 2 },
  },
}));
vi.mock("react-native-health-connect", () => connect);
vi.mock("@kingstinct/react-native-healthkit", () => healthkit);

const opened = vi.spyOn(Linking, "openURL").mockResolvedValue(true);
vi.stubEnv("TZ", "Europe/Berlin"); // before any date below
afterAll(() => void vi.unstubAllEnvs());
beforeEach(() => vi.clearAllMocks());

const now = new Date("2026-05-14T09:30:00");
const first = { last: null, now, weightUnit: "kg" } as const;
const since = { ...first, last: { at: new Date("2026-05-14T08:00:00").toISOString() } };
const ID = "7b0c1f9e-3a53-4b9a-9a43-0f3cf5b0b0a1";

describe("Health Connect", () => {
  it("is there, needs an update or is missing", async () => {
    for (const [status, state] of [
      [1, "missing"],
      [2, "needs_update"],
      [3, "ready"],
    ]) {
      connect.getSdkStatus.mockResolvedValue(status);
      expect(await android.find()).toBe(state);
      await android.open();
    }
    expect(opened).toHaveBeenCalledTimes(2);
    expect(opened.mock.calls[0]?.[0]).toMatch(/^market:/);
    expect(connect.openHealthConnectSettings).toHaveBeenCalledTimes(1);
  });

  it("asks to read one kind, and never to write", async () => {
    const steps = { accessType: "read", recordType: "Steps" };
    connect.requestPermission.mockResolvedValue([{ ...steps, recordType: "Weight" }]);
    expect(await android.ask("steps")).toBe(false);
    connect.requestPermission.mockResolvedValue([steps]);
    expect(await android.ask("steps")).toBe(true);
    expect(connect.requestPermission.mock.calls).toEqual([[[steps]], [[steps]]]);
    connect.getGrantedPermissions.mockResolvedValue([
      steps,
      { accessType: "write", recordType: "Weight" },
      { accessType: "read", recordType: "BloodPressure" },
    ]);
    expect(await android.allowed()).toEqual(["steps", "blood_pressure"]);
  });

  it("takes the phone's own sum for each day", async () => {
    connect.aggregateRecord.mockResolvedValueOnce({ COUNT_TOTAL: 5120 });
    connect.aggregateRecord.mockResolvedValue({ COUNT_TOTAL: 0 });
    const { days } = await android.read("steps", since);
    expect(days).toEqual([{ day: "2026-05-11", metric: "steps", value: 5120 }]);
    expect(connect.aggregateRecord).toHaveBeenCalledTimes(4);
    expect(connect.aggregateRecord.mock.calls[0]).toEqual([
      {
        recordType: "Steps",
        timeRangeFilter: {
          operator: "between",
          startTime: "2026-05-10T22:00:00.000Z",
          endTime: "2026-05-11T22:00:00.000Z",
        },
      },
    ]);

    connect.aggregateRecord.mockResolvedValue({ SLEEP_DURATION_TOTAL: 25_860 });
    expect((await android.read("sleep", since)).days.at(-1)).toEqual({
      day: "2026-05-14",
      metric: "sleep_minutes",
      value: 431,
    });
    connect.aggregateRecord.mockResolvedValue({ BPM_MIN: 52, BPM_MAX: 133 });
    expect((await android.read("heart_rate", since)).days).toHaveLength(8);
  });

  it("finds the lowest and the highest oxygen of each day, on all pages", async () => {
    const seen = (time: string, percentage: number) => ({
      time: new Date(time).toISOString(),
      percentage,
    });
    connect.readRecords.mockResolvedValueOnce({
      records: [seen("2026-05-13T23:30:00", 97), seen("2026-05-14T01:00:00", 96)],
      pageToken: "next",
    });
    connect.readRecords.mockResolvedValueOnce({ records: [seen("2026-05-14T02:00:00", 93.5)] });
    expect((await android.read("oxygen", since)).days).toEqual([
      { day: "2026-05-13", metric: "spo2_low", value: 97 },
      { day: "2026-05-13", metric: "spo2_high", value: 97 },
      { day: "2026-05-14", metric: "spo2_low", value: 93.5 },
      { day: "2026-05-14", metric: "spo2_high", value: 96 },
    ]);
    expect(connect.readRecords.mock.calls[1]?.[1]).toMatchObject({ pageToken: "next" });
  });

  it("takes the weights and blood pressures that are new", async () => {
    const metadata = (changed: string) => ({
      id: ID,
      lastModifiedTime: new Date(changed).toISOString(),
    });
    const time = new Date("2026-05-13T07:00:00").toISOString();
    const weight = { inKilograms: 70.254, inPounds: 154.88 };
    const records = [
      { time, weight, metadata: metadata("2026-05-14T09:00:00") },
      { time, weight, metadata: metadata("2026-05-13T07:00:00") },
      { time, weight },
    ];
    connect.readRecords.mockResolvedValue({ records });
    const { measurements } = await android.read("weight", { ...since, weightUnit: "lb" });
    const reading = { kind: "weight", typed: { value: 154.88, unit: "lb" } };
    expect(measurements).toEqual([{ id: ID, measuredOn: "2026-05-13", reading }]);
    expect((await android.read("weight", first)).measurements).toHaveLength(2);

    const mmHg = (value: number) => ({ inMillimetersOfMercury: value });
    const pressure = { systolic: mmHg(121), diastolic: mmHg(79) };
    connect.readRecords.mockResolvedValue({
      records: [{ time, ...pressure, metadata: metadata("2026-05-14T09:00:00") }],
    });
    expect((await android.read("blood_pressure", since)).measurements).toEqual([
      {
        id: ID,
        measuredOn: "2026-05-13",
        reading: { kind: "blood_pressure", systolic: 121, diastolic: 79 },
      },
    ]);
  });
});

describe("Apple Health", () => {
  it("asks to read one kind, and never to write", async () => {
    healthkit.requestAuthorization.mockResolvedValue(true);
    expect(await iphone.ask("blood_pressure")).toBe(true);
    expect(healthkit.requestAuthorization.mock.calls).toEqual([
      [
        {
          toRead: [
            "HKQuantityTypeIdentifierBloodPressureSystolic",
            "HKQuantityTypeIdentifierBloodPressureDiastolic",
          ],
        },
      ],
    ]);
    // It knows only what was asked, so a screen has to say that.
    expect(iphone.tellsRefusal).toBe(false);
    healthkit.getRequestStatusForAuthorization.mockImplementation(async ({ toRead }) =>
      toRead[0] === "HKQuantityTypeIdentifierStepCount" ? 2 : 1,
    );
    expect(await iphone.allowed()).toEqual(["steps"]);
  });

  it("takes the phone's own numbers for each day", async () => {
    const startDate = new Date("2026-05-14T00:00:00");
    healthkit.queryStatisticsCollectionForQuantity.mockResolvedValue([
      { startDate, sumQuantity: { quantity: 5120, unit: "count" } },
      { startDate: new Date("2026-05-13T00:00:00") },
    ]);
    expect((await iphone.read("steps", since)).days).toEqual([
      { day: "2026-05-14", metric: "steps", value: 5120 },
    ]);
    const [, , from, every, { filter }] =
      healthkit.queryStatisticsCollectionForQuantity.mock.calls[0] ?? [];
    expect(from).toEqual(new Date("2026-05-11T00:00:00"));
    expect(every).toEqual({ day: 1 });
    expect(filter.date.endDate).toEqual(now);

    healthkit.queryStatisticsCollectionForQuantity.mockResolvedValue([
      { startDate, minimumQuantity: { quantity: 0.935 }, maximumQuantity: { quantity: 0.99 } },
    ]);
    expect((await iphone.read("oxygen", since)).days).toEqual([
      { day: "2026-05-14", metric: "spo2_low", value: 93.5 },
      { day: "2026-05-14", metric: "spo2_high", value: 99 },
    ]);
  });

  it("counts only the hours asleep", async () => {
    const hours = (value: number, from: string, to: string) => ({
      value,
      startDate: new Date(from),
      endDate: new Date(to),
    });
    healthkit.queryCategorySamples.mockResolvedValue([
      hours(0, "2026-05-13T22:00:00", "2026-05-14T08:00:00"),
      hours(3, "2026-05-13T23:00:00", "2026-05-14T03:00:00"),
      hours(2, "2026-05-14T03:00:00", "2026-05-14T03:30:00"),
      hours(5, "2026-05-14T03:30:00", "2026-05-14T06:30:00"),
    ]);
    expect((await iphone.read("sleep", since)).days).toEqual([
      { day: "2026-05-14", metric: "sleep_minutes", value: 420 },
    ]);
  });

  it("goes on from Apple's own mark for weights and blood pressures", async () => {
    const startDate = new Date("2026-05-13T07:00:00");
    healthkit.queryQuantitySamplesWithAnchor.mockResolvedValue({
      samples: [{ uuid: ID.toUpperCase(), startDate, quantity: 70 }],
      newAnchor: "two",
    });
    const options = { ...since, last: { ...since.last, anchor: "one" }, weightUnit: "lb" as const };
    expect(await iphone.read("weight", options)).toEqual({
      days: [],
      anchor: "two",
      measurements: [
        {
          id: ID,
          measuredOn: "2026-05-13",
          reading: { kind: "weight", typed: { value: 154.32, unit: "lb" } },
        },
      ],
    });
    expect(healthkit.queryQuantitySamplesWithAnchor.mock.calls[0]?.[1]).toMatchObject({
      anchor: "one",
      unit: "kg",
    });

    const part = (quantityType: string, quantity: number, unit: string) => ({
      quantityType: `HKQuantityTypeIdentifierBloodPressure${quantityType}`,
      quantity,
      unit,
    });
    const objects = [part("Diastolic", 10.5, "kPa"), part("Systolic", 16, "kPa")];
    healthkit.queryCorrelationSamplesWithAnchor.mockResolvedValue({
      correlations: [
        { uuid: ID, startDate, objects },
        { uuid: ID, startDate, objects: [part("Systolic", 120, "mmHg")] },
      ],
      newAnchor: "two",
    });
    expect((await iphone.read("blood_pressure", first)).measurements).toEqual([
      {
        id: ID,
        measuredOn: "2026-05-13",
        reading: { kind: "blood_pressure", systolic: 120, diastolic: 79 },
      },
    ]);
    expect(healthkit.queryCorrelationSamplesWithAnchor.mock.calls[0]?.[1]).not.toHaveProperty(
      "anchor",
    );
  });
});
