import { Platform } from "react-native";

import { GlanceScreen } from "../screens/glance/GlanceScreen";

import type { Feature } from "./types";

export const glance: Feature = {
  key: "glance",
  // No row leads here on an iPhone until it has widgets.
  place: Platform.OS === "android" ? "me" : [],
  title: Platform.OS === "android" ? "phone.out.title.android" : "phone.out.title",
  route: "Glance",
  screen: GlanceScreen,
};
