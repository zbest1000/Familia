// What people do every day: past check-ins, the doses of today, and measurements. The check-in
// itself is in check-in.ts.

import { CorrectCheckInScreen } from "../screens/check-ins/CorrectCheckInScreen";
import { OneCheckInScreen } from "../screens/check-ins/OneCheckInScreen";
import { PastCheckInsScreen } from "../screens/check-ins/PastCheckInsScreen";
import { DoseRefillScreen } from "../screens/doses/DoseRefillScreen";
import { DosesCard } from "../screens/doses/DosesCard";
import { DoseTimesScreen } from "../screens/doses/DoseTimesScreen";
import { PastDosesScreen } from "../screens/doses/PastDosesScreen";
import { TodayScreen } from "../screens/doses/TodayScreen";
import { AddMeasurementScreen } from "../screens/measurements/AddMeasurementScreen";
import { ChangeMeasurementScreen } from "../screens/measurements/ChangeMeasurementScreen";
import { MeasurementsScreen } from "../screens/measurements/MeasurementsScreen";

import type { Feature } from "./types";

export const pastCheckIns: Feature = {
  key: "checkIns",
  place: "records",
  title: "journal.title",
  route: "PastCheckIns",
  screen: PastCheckInsScreen,
  more: [
    { route: "OneCheckIn", title: "journal.one", screen: OneCheckInScreen },
    { route: "CorrectCheckIn", title: "journal.edit", screen: CorrectCheckInScreen },
  ],
};

export const doses: Feature = {
  key: "doses",
  place: "records",
  title: "doses.title",
  route: "Doses",
  screen: TodayScreen,
  more: [
    { route: "PastDoses", title: "doses.past.title", screen: PastDosesScreen },
    { route: "DoseTimes", title: "doses.set.title", screen: DoseTimesScreen },
    { route: "DoseRefill", title: "phone.doses.refill", screen: DoseRefillScreen },
  ],
  HomeCard: DosesCard,
};

export const measurements: Feature = {
  key: "measurements",
  place: "records",
  title: "measurements.title",
  route: "Measurements",
  screen: MeasurementsScreen,
  more: [
    { route: "ChangeMeasurement", title: "measurements.edit", screen: ChangeMeasurementScreen },
  ],
};

export const addMeasurement: Feature = {
  key: "measurements",
  place: "add",
  title: "measurements.add.short",
  pageTitle: "measurements.add",
  route: "AddMeasurement",
  screen: AddMeasurementScreen,
  // So that the screen always has some.
  params: {},
};
