import { BringInOnOpen } from "../screens/health-apps/BringInOnOpen";
import { BroughtInScreen } from "../screens/health-apps/BroughtInScreen";
import { HealthAppsScreen } from "../screens/health-apps/HealthAppsScreen";

import type { Feature } from "./types";

export const healthApps: Feature = {
  key: "healthApps",
  place: "me",
  title: "healthApps.title",
  about: "healthApps.about",
  route: "HealthApps",
  screen: HealthAppsScreen,
  more: [{ route: "BroughtIn", title: "healthApps.broughtIn", screen: BroughtInScreen }],
  // It shows nothing. Home is there as long as someone is signed in.
  HomeCard: BringInOnOpen,
};
