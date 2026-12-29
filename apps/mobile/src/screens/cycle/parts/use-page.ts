import { useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Says something to someone who can't see the screen, and gives it back to be shown. */
export function say(text: string): string {
  AccessibilityInfo.announceForAccessibility(text);
  return text;
}

/**
 * For a screen that becomes another one once something is turned on, ended or deleted. The button
 * that did it is gone then, and the person may be far down the old one. With `key` on its
 * `Screen`, it begins at the top again, where `said` is: show it with `Said`, which reads it aloud.
 */
export function usePage() {
  const [{ key, said }, setPage] = useState<{ key: number; said: string | null }>({
    key: 0,
    said: null,
  });
  return {
    key,
    said,
    turn: (text: string | null) => setPage((page) => ({ key: page.key + 1, said: text })),
  };
}
