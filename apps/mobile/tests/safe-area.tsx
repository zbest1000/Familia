// React Native's safe areas, without a phone.

import { createContext, useContext, type ReactNode } from "react";

export const SafeAreaProvider = ({ children }: { children: ReactNode }) => children;
/** As on an iPhone with a notch. */
export const SafeAreaInsetsContext = createContext({ top: 47, bottom: 34, left: 0, right: 0 });
export const useSafeAreaInsets = () => useContext(SafeAreaInsetsContext);
export const SafeAreaView = "SafeAreaView";
