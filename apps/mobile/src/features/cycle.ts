import { CycleDayScreen } from "../screens/cycle/CycleDayScreen";
import { CycleHomeCard } from "../screens/cycle/CycleHomeCard";
import { CycleScreen } from "../screens/cycle/CycleScreen";
import { PastCyclesScreen } from "../screens/cycle/PastCyclesScreen";
import { PregnancyCheckInScreen } from "../screens/pregnancy/PregnancyCheckInScreen";
import { PregnancyHomeCard } from "../screens/pregnancy/PregnancyHomeCard";
import { PregnancyScreen } from "../screens/pregnancy/PregnancyScreen";

import type { Feature } from "./types";

/** The way to both is there for everyone: nothing that they said about themselves decides it. */
export const cycle: Feature = {
  key: "cycle",
  place: ["add", "records"],
  title: "cycle.title",
  route: "Cycle",
  screen: CycleScreen,
  more: [
    { route: "CycleDay", title: "cycle.title", screen: CycleDayScreen },
    { route: "PastCycles", title: "cycle.past.title", screen: PastCyclesScreen },
  ],
  HomeCard: CycleHomeCard,
};

export const pregnancy: Feature = {
  key: "pregnancy",
  place: "records",
  title: "pregnancy.title",
  route: "Weeks",
  screen: PregnancyScreen,
  more: [
    { route: "WeeksCheckIn", title: "pregnancy.checkIn.title", screen: PregnancyCheckInScreen },
  ],
  HomeCard: PregnancyHomeCard,
};
