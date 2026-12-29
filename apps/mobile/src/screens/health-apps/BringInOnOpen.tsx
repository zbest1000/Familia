import { useEffect } from "react";
import { AppState } from "react-native";

import { useHealthSync } from "./use-health-sync";

/**
 * Brings in new numbers when the app opens and when it comes back to the front. It is on Home,
 * which is there as long as someone is signed in, and shows nothing: what went wrong is on the
 * screen about health apps.
 */
export function BringInOnOpen() {
  const { sync } = useHealthSync();
  useEffect(() => {
    if (!sync) return;
    void sync.bringInIfDue();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") void sync.bringInIfDue();
    });
    return () => front.remove();
  }, [sync]);
  return null;
}
