import { Text } from "@familia/ui-mobile";
import { useEffect, useRef } from "react";

import { usePage } from "./page";

import type { Text as RNText, TextStyle } from "react-native";

/**
 * A title that a screen reader can jump to. `level` 1 is the one of the page, and there is one:
 * `Screen` draws it, unless it has `head="own"`.
 */
export function Heading({
  level = 2,
  isGreeting = false,
  children,
  style,
}: {
  level?: 1 | 2 | 3;
  /** Larger: on Home, and where they sign in. */
  isGreeting?: boolean;
  children: string;
  style?: TextStyle;
}) {
  const ref = useRef<RNText>(null);
  const { setTitle, onTitle } = usePage();
  // When the page changes below it, a screen reader goes on from here.
  useEffect(() => (level === 1 ? setTitle(ref) : undefined), [level, setTitle]);
  return (
    <Text
      ref={ref}
      variant={isGreeting ? "display" : level === 1 ? "h1" : level === 2 ? "h2" : "h3"}
      accessibilityRole="header"
      {...(level === 1 && { onLayout: onTitle })}
      {...(style && { style })}
    >
      {children}
    </Text>
  );
}
