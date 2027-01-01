import { CheckInScreen } from "../screens/check-ins/CheckInScreen";

import type { Feature } from "./types";

export const checkIn: Feature = {
  key: "checkIns",
  place: "add",
  title: "add.checkIn",
  about: "add.checkIn.about",
  route: "CheckIn",
  screen: CheckInScreen,
  // So that the screen always has some.
  params: {},
};
