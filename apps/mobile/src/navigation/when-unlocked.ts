import { AppState } from "react-native";

import { on } from "../../modules/glance";

/**
 * When what the phone keeps can surely be read and written: they have the app in front of them, or
 * the phone was unlocked while the app was at the back. Gives what stops it.
 */
export function whenUnlocked(hear: () => void): () => void {
  const front = AppState.addEventListener("change", (state) => {
    if (state === "active") hear();
  });
  const stopUnlocked = on("unlocked", hear);
  return () => {
    front.remove();
    stopUnlocked();
  };
}
