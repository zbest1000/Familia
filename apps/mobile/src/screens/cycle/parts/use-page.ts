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
 * that did it is gone then, and the person may be far down the old one. With `key` on its
 * `Screen`, it begins at the top again, and says there what was done: put `JustDone` around it.
 * Once they leave the page, it is no longer news.
 */
export function usePage() {
  const navigation = useNavigation();
  const [page, setPage] = useState<{
    key: number;
    said: string | null;
    /** Something was done here since they came, so what was done on the page before is old. */
    isNewer: boolean;
  }>({ key: 0, said: null, isNewer: false });
  useEffect(
    () =>
      navigation.addListener("blur", () =>
        setPage(({ key }) => ({ key, said: null, isNewer: false })),
      ),
    [navigation],
  );
  return {
    ...page,
    turn: (said: string) => setPage(({ key }) => ({ key: key + 1, said, isNewer: true })),
    /** For a change that shows by itself: takes the line away, and says nothing. */
    hush: () => setPage(({ key }) => ({ key, said: null, isNewer: true })),
  };
}
