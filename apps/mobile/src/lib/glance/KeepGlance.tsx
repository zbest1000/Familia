import { useEffect } from "react";
import { AppState } from "react-native";

import { on } from "../../../modules/glance";
import { onSaved } from "../api";

import { forget, refresh, rest } from "./keep";

/**
 * Brings widgets up to date when the app opens or comes back to the front, after each change that is
 * saved, and when the phone is in another time zone. It shows nothing.
 */
export function KeepGlance() {
  useEffect(() => {
    const now = () => void refresh();
    now();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") now();
    });
    const stopSaved = onSaved(now);
    const stopZone = on("zoneChanged", now);
    return () => {
      front.remove();
      stopSaved();
      stopZone();
    };
  }, []);
  return null;
}

/** While their account can't be used, nothing of it is outside the app. */
export function useRestGlance(cantBeUsed: boolean): void {
  useEffect(() => {
    if (cantBeUsed) void rest();
  }, [cantBeUsed]);
}

/** At a start without anyone, also if nobody could tell before who it was. */
export function useForgetGlance(nobody: boolean): void {
  useEffect(() => {
    if (nobody) void forget("ended").catch(() => undefined);
  }, [nobody]);
}
