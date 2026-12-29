import { ink } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { StyleSheet, type TextStyle } from "react-native";

/** A title that a screen reader can jump to. `level` 1 is the one of the screen. */
export function Heading({
  level = 2,
  children,
  style,
}: {
  level?: 1 | 2 | 3;
  children: string;
  style?: TextStyle;
}) {
  const variant = level === 1 ? "h1" : level === 2 ? "h2" : "h3";
  return (
    <Text
      variant={variant}
      accessibilityRole="header"
      style={StyleSheet.flatten([styles.title, style])}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({ title: { color: ink[900] } });
