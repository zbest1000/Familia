import { useNavigation } from "@react-navigation/native";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

/**
 * Calls `hide` when the page is not in front any more: the app goes to the back, or they open
 * another page. For what someone pressed to see, and must press again to see again.
 */
export function useWhenHidden(hide: () => void): void {
  const navigation = useNavigation();
  const now = useRef(hide);
  now.current = hide;
  useEffect(() => {
    const back = AppState.addEventListener("change", (state) => {
      if (state === "background") now.current();
    });
    const stopBlur = navigation.addListener("blur", () => now.current());
    return () => {
      back.remove();
      stopBlur();
    };
  }, [navigation]);
}
