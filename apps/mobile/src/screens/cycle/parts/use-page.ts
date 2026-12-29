import { useNavigation } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Says something to someone who can't see the screen, and gives it back to be shown. */
export function say(text: string): string {
  AccessibilityInfo.announceForAccessibility(text);
  return text;
}

/**
 * For a screen that becomes another one once something is turned on, ended or deleted. The button
 * that did it is gone then, and the person may be far down the old one. With `key` and `said` on its
 * `Screen`, it begins at the top again, and says there what was done, and nothing older.
 * Once they leave the page, it is no longer news.
 */
export function usePage() {
  const navigation = useNavigation();
  const [page, setPage] = useState<{
    key: number;
    /** Undefined until something is done here: then what was done on the page before is still new. */
    said: string | null | undefined;
  }>({ key: 0, said: undefined });
  useEffect(
    () => navigation.addListener("blur", () => setPage(({ key }) => ({ key, said: undefined }))),
    [navigation],
  );
  return {
    ...page,
    turn: (said: string) => setPage(({ key }) => ({ key: key + 1, said })),
    /** For a change that shows by itself: takes the line away, and says nothing. */
    hush: () => setPage(({ key }) => ({ key, said: null })),
  };
}
