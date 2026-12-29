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

/**
 * The same for a form. It stays open while they type something that makes it sensitive, and is
 * covered after they left the app, also if only the switch in it says so.
 */
export function useFormShown({
  isSaved,
  isTyped,
  atFirst,
}: {
  /** Whether what is saved is sensitive. They have pressed Show where they come from. */
  isSaved: boolean;
  /** Whether the switch of the form is on. */
  isTyped: boolean;
  /** Whether to show at once what was typed before. */
  atFirst: boolean;
}) {
  const saved = useShown(isSaved, { atFirst: true });
  const { isShown, show } = useShown(isTyped, { atFirst: atFirst || isSaved });
  // Each time, because leaving the app takes it back: what they type after that stays open too.
  useEffect(() => {
    if (!isTyped) show();
  });
  return {
    isShown: saved.isShown && isShown,
    show: () => {
      saved.show();
      show();
    },
  };
}
