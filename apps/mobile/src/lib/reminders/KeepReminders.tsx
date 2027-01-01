import { useEffect } from "react";
import { AppState } from "react-native";

import { useGo } from "../../navigation/go";
import { onSaved } from "../api";

import { followZone, forget, refresh } from "./keep";
import { onOpened } from "./phone";
import { isOwn } from "./planning";

/**
 * Plans the reminders when the app opens or comes back to the front, and after each change that
 * is saved: a dose that is marked needs no reminder any more. It shows nothing.
 */
export function KeepReminders() {
  const go = useGo();
  useEffect(() => {
    void refresh();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    const stopSaved = onSaved(() => void refresh());
    return () => {
      front.remove();
      stopSaved();
    };
  }, []);
  useEffect(
    () =>
      onOpened(({ id, local, zone }) => {
        if (isOwn(id)) go.to("Reminders", { local, zone });
      }),
    [go],
  );
  return null;
}

/**
 * While someone is signed in, also before it is known whether their account can be used: the
 * reminders go by the clock of where the phone is. For that nothing has to be asked.
 */
export function useZoneOfPhone(isSignedIn: boolean): void {
  useEffect(() => {
    if (!isSignedIn) return;
    void followZone();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") void followZone();
    });
    return () => front.remove();
  }, [isSignedIn]);
}

/** While nobody can use the app, this phone reminds nobody. */
export function useForgetReminders(nobody: boolean): void {
  useEffect(() => {
    if (nobody) void forget();
  }, [nobody]);
}
