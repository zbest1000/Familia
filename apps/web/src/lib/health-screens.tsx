// The seven screens of "Your health": what each asks, and whether it was answered.

import { HEALTH_SCREENS as COUNT, type HealthProfile, type NoneStatement } from "@familia/domain";

import {
  Basics,
  CancerAndGenes,
  type QuestionsProps,
  RecordsOrNone,
  Smoking,
} from "@/lib/health/questions";
import { Relatives } from "@/lib/health/relatives";
import { isTheirs, type Records } from "@/lib/health/use-health";

import type { CopyKey } from "@familia/copy";
import type { Route } from "next";
import type { ComponentType } from "react";

export type HealthScreen = {
  title: CopyKey;
  /** Why it asks, in one sentence. */
  why: CopyKey;
  Questions: ComponentType<QuestionsProps>;
  /**
   * By anything that the person said, also "I don't know" and "I'd rather not say", and by any
   * record, also one that is over: `all` has those too.
   */
  answered: (profile: HealthProfile, all: Records) => boolean;
  /** The statement on it that a record can end. */
  statement?: NoneStatement;
  /** Hidden in Me until someone asks to see it. */
  sensitive?: true;
};

type Key = keyof HealthProfile["answers"];
const has =
  (...keys: Key[]) =>
  ({ answers }: HealthProfile) =>
    // eslint-disable-next-line security/detect-object-injection -- our own names
    keys.some((key) => answers[key] !== undefined);

/** In their order. The first one has the number 1. */
export const HEALTH_SCREENS: HealthScreen[] = [
  {
    title: "health.basics",
    why: "health.basics.why",
    Questions: Basics,
    answered: has("sexAtBirth", "organs", "heightCm", "weightKg"),
  },
  {
    title: "allergies.title",
    why: "health.allergies.why",
    Questions: RecordsOrNone("allergies"),
    answered: (profile, { allergies }) => allergies.some(isTheirs) || has("noAllergies")(profile),
    statement: "noAllergies",
  },
  {
    title: "medications.title",
    why: "health.medications.why",
    Questions: RecordsOrNone("medications"),
    answered: (profile, { medications }) =>
      medications.some(isTheirs) || has("noMedications")(profile),
    statement: "noMedications",
  },
  {
    title: "conditions.title",
    why: "health.conditions.why",
    Questions: RecordsOrNone("conditions"),
    answered: (profile, { conditions }) =>
      conditions.some(isTheirs) || has("noConditions")(profile),
    statement: "noConditions",
  },
  {
    title: "health.smoking",
    why: "health.smoking.why",
    Questions: Smoking,
    answered: has("smoking"),
  },
  {
    title: "health.cancer",
    why: "health.cancer.why",
    Questions: CancerAndGenes,
    answered: has("hadCancer", "riskGene"),
    sensitive: true,
  },
  {
    title: "health.relatives",
    why: "health.relatives.why",
    Questions: Relatives,
    answered: (profile) => profile.familyHistory.length > 0 || has("familyHistoryNone")(profile),
    statement: "familyHistoryNone",
    sensitive: true,
  },
];
if (HEALTH_SCREENS.length !== COUNT) throw new Error("the API counts other screens");

/** What each statement says, as the person chose it. */
export const STATEMENT_TEXTS: Record<NoneStatement, CopyKey> = {
  noAllergies: "health.allergies.none",
  noMedications: "health.medications.none",
  noConditions: "health.conditions.none",
  familyHistoryNone: "health.relatives.none",
};

/** The one with this number, counted from 1. */
export const screenOf = (number: number): HealthScreen => {
  const screen = HEALTH_SCREENS[number - 1];
  if (!screen) throw new RangeError("no such screen");
  return screen;
};

const NUMBERS = HEALTH_SCREENS.map((_, i) => i + 1);

export const countAnswered = (profile: HealthProfile, all: Records): number =>
  HEALTH_SCREENS.filter(({ answered }) => answered(profile, all)).length;

const isSkipped = (number: number, profile: HealthProfile, all: Records) =>
  !screenOf(number).answered(profile, all);

/** Where to go on: the first screen that they have not seen, or else the first they skipped. */
export function nextScreen(profile: HealthProfile, all: Records): number | "done" {
  return (
    NUMBERS.find((number) => !profile.seenScreens.includes(number)) ??
    NUMBERS.find((number) => isSkipped(number, profile, all)) ??
    "done"
  );
}

/**
 * What follows `number`: what is left after it, so that nobody goes round in circles. None of
 * the screens with something `unsaved` is passed, and one before this comes before the end.
 */
export function screenAfter(
  number: number,
  profile: HealthProfile,
  all: Records,
  unsaved: number[],
): number | "done" {
  const isLeft = (one: number) =>
    !profile.seenScreens.includes(one) || isSkipped(one, profile, all) || unsaved.includes(one);
  return (
    NUMBERS.find((one) => one > number && isLeft(one)) ??
    NUMBERS.find((one) => one < number && unsaved.includes(one)) ??
    "done"
  );
}

/** Nothing in it says what a screen asks: others can see an address. */
export const screenPage = (screen: number | "done"): Route =>
  screen === "done" ? "/setup/done" : `/setup/health/${screen}`;
