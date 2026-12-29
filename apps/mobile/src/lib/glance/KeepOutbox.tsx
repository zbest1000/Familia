import { useEffect } from "react";
import { AppState } from "react-native";

import { on } from "../../../modules/glance";

import { send, stopSending } from "./outbox";

/**
 * Sends what was pressed on the watch or said to Siri: when the app opens or comes back to the front,
 * when the phone is unlocked, and when something new is there. It shows nothing.
 */
export function KeepOutbox() {
  useEffect(() => {
    const now = () => void send();
    now();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") now();
    });
    const stopAction = on("action", now);
    const stopUnlocked = on("unlocked", now);
    return () => {
      front.remove();
      stopAction();
      stopUnlocked();
      stopSending();
    };
  }, []);
  return null;
}
