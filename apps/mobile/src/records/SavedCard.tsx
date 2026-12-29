import { useEffect } from "react";
import { AccessibilityInfo, View } from "react-native";

import { Button, Saved } from "../ui";

/**
 * In place of a form that was saved: what became of it, and where to go from here. The page has
 * `head="own"`, because this is its title.
 */
export function SavedCard({
  text,
  next,
}: {
  text: string;
  /** The first one is the main way on. */
  next: { label: string; onPress: () => void }[];
}) {
  useEffect(() => AccessibilityInfo.announceForAccessibility(text), [text]);
  return (
    <Saved text={text}>
      {next.map(({ label, onPress }, at) => (
        <View key={label}>
          <Button
            look={at === 0 ? "main" : at === 1 ? "second" : "quiet"}
            label={label}
            onPress={onPress}
          />
        </View>
      ))}
    </Saved>
  );
}
