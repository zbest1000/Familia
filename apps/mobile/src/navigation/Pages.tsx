import { NavigationContainer } from "@react-navigation/native";

import { keepPage, pageInMemory } from "../lib/in-memory";

import { theme } from "./theme";

import type { ReactNode } from "react";

/**
 * Around a navigator, and only once it is known `whose` pages these are: it takes the page that was
 * open for good as soon as it is drawn, so before that it could give it to someone else. Null for
 * the pages before signing in. Nothing of those is kept.
 */
export function Pages({ whose, children }: { whose: string | null; children: ReactNode }) {
  return (
    <NavigationContainer
      // Another one for another person.
      key={whose}
      theme={theme}
      {...(whose !== null && {
        // The page that was open, if the phone draws the app anew.
        initialState: pageInMemory(whose),
        onStateChange: (now) => keepPage(whose, now),
      })}
    >
      {children}
    </NavigationContainer>
  );
}
