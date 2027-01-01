import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

let isBold = false;
let isAsked = false;
const hearing = new Set<() => void>();

function set(next: boolean) {
  if (next === isBold) return;
  isBold = next;
  hearing.forEach((heard) => heard());
}

function subscribe(heard: () => void) {
  hearing.add(heard);
  if (!isAsked) {
    isAsked = true;
    // Once for the whole app, and not for each text. If the phone doesn't say, it stays off.
    AccessibilityInfo.addEventListener("boldTextChanged", set);
    AccessibilityInfo.isBoldTextEnabled().then(set, () => {});
  }
  return () => void hearing.delete(heard);
}

/** Whether "Bold Text" of an iPhone is on. Android has no such answer for apps. */
export const useBoldText = (): boolean => useSyncExternalStore(subscribe, () => isBold);
