import { StyleSheet } from "react-native";

import { Problem, Text } from "../../ui";

/** What became of the last tap. */
export function Said({ said }: { said: { text: string; failed: boolean } | null }) {
  if (!said) return null;
  return said.failed ? (
    <Problem text={said.text} />
  ) : (
    <Text variant="bodySmall" style={styles.done}>
      {said.text}
    </Text>
  );
}

const styles = StyleSheet.create({ done: { fontWeight: "500" } });
