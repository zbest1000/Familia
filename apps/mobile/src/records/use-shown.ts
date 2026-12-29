import { useEffect, useState } from "react";
import { AppState } from "react-native";

/**
 * Whether something sensitive shows what it says. Only after the person pressed Show, and not
 * any more once they leave the app: someone else may hold the phone when it comes back, and the
 * phone has a small picture of each app that was open.
 */
export function useShown(isSensitive: boolean, { atFirst = false } = {}) {
  const [asked, setAsked] = useState(atFirst);
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => {
      if (state !== "active") setAsked(false);
    });
    return () => app.remove();
  }, []);
  return {
    isShown: !isSensitive || asked,
    show: () => setAsked(true),
    hide: () => setAsked(false),
  };
}
