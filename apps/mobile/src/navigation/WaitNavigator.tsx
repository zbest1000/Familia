import { t, type CopyKey } from "@familia/copy";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { devices, privacy } from "../features/me";
import { GuardianCodeScreen } from "../screens/teen/GuardianCodeScreen";
import { GuardianWaitScreen } from "../screens/teen/GuardianWaitScreen";

import { Page, usePageOptions } from "./Page";

import type { ComponentType } from "react";

const Stack = createNativeStackNavigator();

/** All that the API still answers for them. Anything about health has no route here. */
const PAGES: { route: string; title: CopyKey; screen: unknown }[] = [
  { route: "GuardianCode", title: "teen.link.code", screen: GuardianCodeScreen },
  ...[privacy, devices].flatMap(({ more = [], ...first }) => [first, ...more]),
];

/** In place of the five places, for a teen who waits for a guardian: that page, and the few around it. */
export function WaitNavigator() {
  return (
    <Stack.Navigator screenOptions={usePageOptions()}>
      <Stack.Screen
        name="GuardianWait"
        component={GuardianWaitScreen}
        options={{ title: t("en", "teen.wait.title"), headerShown: false }}
      />
      {PAGES.map(({ route, title, screen }) => (
        <Stack.Screen
          key={route}
          name={route}
          component={screen as ComponentType}
          options={{ title: t("en", title) }}
          layout={({ children }) => <Page title={t("en", title)}>{children}</Page>}
        />
      ))}
    </Stack.Navigator>
  );
}
