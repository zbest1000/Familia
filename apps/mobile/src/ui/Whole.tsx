import { useRef, type ReactNode } from "react";
import { View } from "react-native";

import { WholeContext } from "./page";

/**
 * A heading with what belongs to it, such as a card with a name, its fields and its button. When the
 * page goes to something in it, as to "Saved." or to a field that is wrong, it begins at the heading,
 * as long as both have room. And while they type in it, its button stays above the keyboard. Put it
 * around everything that comes and goes in place: else the page stops with half of a name.
 */
export function Whole({ children }: { children: ReactNode }) {
  const all = useRef<View>(null);
  return (
    <WholeContext value={all}>
      <View ref={all} collapsable={false}>
        {children}
      </View>
    </WholeContext>
  );
}
