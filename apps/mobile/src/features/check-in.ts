import { CheckInScreen } from "../screens/CheckInScreen";

import type { Feature } from "./types";

export const checkIn: Feature = {
  key: "checkIns",
  place: "add",
  title: "add.checkIn",
  about: "add.checkIn.about",
  route: "CheckIn",
  screen: CheckInScreen,
};
