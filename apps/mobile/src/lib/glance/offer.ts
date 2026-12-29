// The way to the switches for someone who presses a widget that says nothing yet: once on this
// phone, on Today's medications. It is only that they saw it, and nothing about them, so it stays
// when they sign out.

import * as SecureStore from "expo-secure-store";
import { useEffect, useState, useSyncExternalStore } from "react";

import { oneByOne, onlyHere } from "../in-parts";

import { glanceNow, hasWidgets, look } from "./keep";

const KEY = "familia.widgets.offered";
const inTurn = oneByOne();

/** Goes up each time that a widget opens Today's medications. */
let presses = 0;
/** Those before it are answered already. */
let answered = 0;
let hearing: Array<() => void> = [];
const onPress = (fn: () => void) => {
  hearing.push(fn);
  return () => {
    hearing = hearing.filter((one) => one !== fn);
  };
};

/** `familia://doses` was opened. Only a widget does so, as far as anyone knows. */
export function widgetPressed(): void {
  presses++;
  for (const fn of hearing) fn();
}

/** Whether to show it now. From then on it is seen. If the phone can't tell, there is none. */
const take = (): Promise<boolean> =>
  inTurn(async () => {
    if (!hasWidgets()) return false;
    if ((await SecureStore.getItemAsync(KEY)) !== null) return false;
    // It also asks nothing of the API.
    await look();
    if (glanceNow()?.on.has("nextDose") !== false) return false;
    // First, or it would come back if this fails.
    await SecureStore.setItemAsync(KEY, "1", onlyHere());
    return true;
  }).catch(() => false);

/** For the page that the widget opens. `close`: they chose, or don't want it. */
export function useOffer(): { isShown: boolean; close: () => void } {
  const pressed = useSyncExternalStore(onPress, () => presses);
  const [isShown, setIsShown] = useState(false);
  useEffect(() => {
    if (pressed === answered) return;
    answered = pressed;
    void take().then((isWanted) => {
      if (isWanted) setIsShown(true);
    });
  }, [pressed]);
  return { isShown, close: () => setIsShown(false) };
}
