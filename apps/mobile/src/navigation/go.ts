import { useNavigation, type NavigationProp } from "@react-navigation/native";
import { useMemo } from "react";

import { openWebsite } from "../lib/website";

import type { Entry } from "../features";

/** The five at the bottom of the app. */
const PLACES = ["Home", "Records", "Add", "Family", "Me"];

export type Go = {
  /** Opens a screen by its route name, or one of the five places, such as "Records". */
  to: (route: string, params?: object) => void;
  /** To the screen before this one. */
  back: () => void;
  /** What a row leads to: a screen, or a page of the website. */
  open: (entry: Entry) => void;
};

/** The ways from one screen to another. */
export function useGo(): Go {
  const navigation = useNavigation<NavigationProp<Record<string, object | undefined>>>();
  return useMemo(() => {
    const to = (route: string, params?: object) =>
      PLACES.includes(route)
        ? // Back to the ones that are there. Without `pop` there would be a second Home on top.
          navigation.navigate("Places", { screen: route }, { pop: true })
        : navigation.navigate(route, params);
    return {
      to,
      back: () => navigation.goBack(),
      open: ({ opens }) =>
        "page" in opens ? void openWebsite(opens.page) : to(opens.route, opens.params),
    };
  }, [navigation]);
}
