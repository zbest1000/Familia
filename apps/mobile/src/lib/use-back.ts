import { useNavigation, usePreventRemove } from "@react-navigation/native";
import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";

/**
 * What the Back button of an Android phone does on this screen. The navigator handles it for
 * whole screens already. This is for steps inside one: `onBack` says true if it went back a
 * step, and false to leave the screen as usual.
 *
 * `isStep`: the whole page became another one, such as a form in place of what it changes, and Back
 * leads to the one before. Then the arrow in the header and the swipe of an iPhone do that too.
 */
export function useBack(onBack: () => boolean, isStep = false): void {
  const navigation = useNavigation();
  const now = useRef(onBack);
  now.current = onBack;
  useEffect(() => {
    const button = BackHandler.addEventListener("hardwareBackPress", () =>
      navigation.isFocused() ? now.current() : false,
    );
    return () => button.remove();
  }, [navigation]);
  usePreventRemove(isStep, ({ data: { action } }) => {
    // Both of those pop the page. `goBack` is the page itself, which is done and leaves.
    if (action.type !== "POP" || !now.current()) navigation.dispatch(action);
  });
}
