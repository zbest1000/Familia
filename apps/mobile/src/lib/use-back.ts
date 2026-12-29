import { useNavigation } from "@react-navigation/native";
import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";

/**
 * What the Back button of an Android phone does on this screen. The navigator handles it for
 * whole screens already. This is for steps inside one: `onBack` says true if it went back a
 * step, and false to leave the screen as usual.
 */
export function useBack(onBack: () => boolean): void {
  const navigation = useNavigation();
  const now = useRef(onBack);
  now.current = onBack;
  useEffect(() => {
    const button = BackHandler.addEventListener("hardwareBackPress", () =>
      navigation.isFocused() ? now.current() : false,
    );
    return () => button.remove();
  }, [navigation]);
}
