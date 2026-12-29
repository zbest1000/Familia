import { ink, radius, space } from "@familia/tokens";
import { createContext } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import type { ReactNode } from "react";

/** Whether something is in a card, where a question is written a little smaller. */
export const InCard = createContext(false);

type Props = {
  children: ReactNode;
  /** `soft` is a quiet block without an edge. */
  tone?: "white" | "soft";
  style?: ViewStyle;
};

/** One object, or one question. Not around a paragraph, and never in another card. */
export function Card({ children, tone = "white", style }: Props) {
  return (
    <InCard value={true}>
      <View style={[styles.card, tone === "soft" && styles.soft, style]}>{children}</View>
    </InCard>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: ink[200],
    padding: space.s4,
  },
  // The edge stays, unseen, so that both are of the same size.
  soft: { backgroundColor: ink[50], borderColor: ink[50] },
});
