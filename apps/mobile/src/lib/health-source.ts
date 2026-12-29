// The one way in which the app reads from the health app of the phone. Screens and health-sync.ts
// know only this, and not which phone it is. Nothing here can write to the health app.

import { nativeHealth } from "./native-health";

import type { DayNumber, HealthApp, ImportedMeasurement } from "@familia/domain";

/** The kinds that a person can turn on, in the order of the screen. */
export const HEALTH_TYPES = [
  "steps",
  "sleep",
  "heart_rate",
  "oxygen",
  "weight",
  "blood_pressure",
] as const;
export type HealthType = (typeof HEALTH_TYPES)[number];

/** How far a kind was read before. `anchor` is the phone's own mark, if it has any. */
export type Last = { at: string; anchor?: string | undefined };

export type DayValue = Omit<DayNumber, "source">;
export type NewNumbers = {
  days: DayValue[];
  /** Not checked yet: another app may have saved something that can't be. */
  measurements: { id: string; reading: ImportedMeasurement["reading"]; measuredOn: string }[];
  anchor?: string | undefined;
};

export interface HealthSource {
  app: HealthApp;
  /** False if the phone doesn't tell whether the person said no. */
  tellsRefusal: boolean;
  /** Whether the health app is there. */
  find(): Promise<"ready" | "needs_update" | "missing">;
  /** The kinds that can be read now, or that were asked for if the phone doesn't tell more. */
  allowed(): Promise<HealthType[]>;
  /** Shows the question of the phone. Only after the person pressed a button for this kind. */
  ask(type: HealthType): Promise<boolean>;
  /** What is new since `last`, and what may have changed since then. */
  read(
    type: HealthType,
    options: { last: Last | null; now: Date; weightUnit: "kg" | "lb" },
  ): Promise<NewNumbers>;
  /** Opens the health app, or the place to get it. */
  open(): Promise<void>;
}

/** That of this phone. Null where there is none, as in the tests. */
export const healthSource = (): HealthSource | null => nativeHealth;
