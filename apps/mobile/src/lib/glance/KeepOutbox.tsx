import { useEffect } from "react";
import { AppState } from "react-native";

import { on } from "../../../modules/glance";

import { glanceNow, onGlance } from "./keep";
import { send, stopSending } from "./outbox";

/** Whether the next dose is in the widgets now. Null while nobody knows. */
function hasDoses(): boolean | null {
  const now = glanceNow();
  return now && now.on.has("nextDose") && !now.notYet.has("nextDose");
}

/**
 * Sends what was pressed on the watch or said to Siri: when the app opens or comes back to the front,
 * when the phone is unlocked, and when something new is there. Also when the next dose comes into the
 * widgets or goes: they show which of its times wait, and only the outbox knows that. It shows
 * nothing itself.
 */
export function KeepOutbox() {
  useEffect(() => {
    let hadDoses = hasDoses();
    const now = () => void send();
    now();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") now();
    });
    const stopAction = on("action", now);
    const stopUnlocked = on("unlocked", now);
    const stopGlance = onGlance(() => {
      const has = hasDoses();
      if (has === null || has === hadDoses) return;
      hadDoses = has;
      now();
    });
    return () => {
      front.remove();
      stopGlance();
      stopAction();
      stopUnlocked();
      stopSending();
    };
  }, []);
  return null;
}
