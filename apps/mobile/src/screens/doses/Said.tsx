import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { IntoView, Problem, Said as Done } from "../../ui";

import type { SaidOfTap } from "./use-send";

/** What became of the last tap, at the dose that it is about. */
export function Said({ said }: { said: SaidOfTap | null }) {
  if (!said) return null;
  // `useSend` has read this aloud already, and `Done` reads itself.
  if (said.failed) return <Problem text={said.text} isUnsure={said.isUnsure} />;
  return <Done text={said.text} />;
}

/**
 * Put it first in the row of a dose. If a tap failed, the page goes there: to the name, so that it is
 * seen what the message below is about. Once more after the page has loaded again, because that can
 * put a line above all doses, and later than the page follows by itself.
 */
export function ToWhatFailed({ said }: { said: SaidOfTap | null }) {
  if (!said?.failed) return null;
  return (
    <View style={styles.top}>
      <IntoView key={said.isLookedUp ? "after" : "before"}>{null}</IntoView>
    </View>
  );
}

const styles = StyleSheet.create({
  // The time stands above it, and is seen too.
  top: { position: "absolute", top: -space.s2, left: 0 },
});
