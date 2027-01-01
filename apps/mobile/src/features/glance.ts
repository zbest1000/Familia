import { Platform } from "react-native";

import { canKeep } from "../../modules/glance";
import { GlanceScreen } from "../screens/glance/GlanceScreen";

import type { Feature } from "./types";

export const glance: Feature = {
  key: "glance",
  // No row leads here in a build for an iPhone without the part that the widgets read from.
  place: Platform.OS === "android" || canKeep ? "me" : [],
  title: Platform.OS === "android" ? "phone.out.title.android" : "phone.out.title",
  route: "Glance",
  screen: GlanceScreen,
};
