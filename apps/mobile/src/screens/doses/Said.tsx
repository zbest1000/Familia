import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { IntoView, Problem, Said as Done } from "../../ui";

import type { DosePage } from "./use-doses";
import type { SaidOfTap } from "./use-send";
import type { ReactNode } from "react";

/** What became of the last tap, at the dose that it is about. */
export function Said({ said }: { said: SaidOfTap | null }) {
  if (!said) return null;
  // `useSend` has read this aloud already, and `Done` reads itself.
  if (said.failed) return <Problem text={said.text} isUnsure={said.isUnsure} />;
  return <Done text={said.text} />;
}

/**
 * Put it first in the row of a dose. If a tap failed, the page goes there: to the name, so that it is
 * seen what the message below is about. Once more if a line came above all doses after that, which can
 * be later than the page follows by itself: see `goesAgain`.
 */
export function ToWhatFailed({ said }: { said: SaidOfTap | null }) {
  if (!said?.failed) return null;
  return (
    <View style={styles.top}>
      <IntoView key={said.goesAgain ? "after" : "before"}>{null}</IntoView>
    </View>
  );
}

/** Put it around the whole screen. It notes each touch, also one that begins to scroll. */
export function Touched({ page, children }: { page: DosePage; children: ReactNode }) {
  return (
    <View
      onTouchStart={() => {
        page.touches.current++;
      }}
      style={styles.all}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flex: 1 },
  // The time stands above it, and is seen too.
  top: { position: "absolute", top: -space.s2, left: 0 },
});
