import { t, type CopyKey } from "@familia/copy";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { type ComponentType } from "react";

import { features, kindOf } from "../features";
import { KnowsMyHealth } from "../lib/my-health";
import { useMe } from "../lib/signed-in";
import { FamilyScreen } from "../screens/FamilyScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { AddScreen, MeScreen, RecordsScreen } from "../screens/PlaceScreens";

import { Page, usePageOptions } from "./Page";
import { AboveBar, PlacesBar } from "./PlacesBar";

type PlaceTab = {
  /** Also the name of its icon, in small letters. */
  name: string;
  title: CopyKey;
  screen: ComponentType;
  onlyWithFamily?: boolean;
};

/** The same five places as at the bottom of the website. */
const PLACES: PlaceTab[] = [
  { name: "Home", title: "nav.home", screen: HomeScreen },
  { name: "Records", title: "nav.records", screen: RecordsScreen },
  { name: "Add", title: "nav.add", screen: AddScreen },
  { name: "Family", title: "nav.family", screen: FamilyScreen, onlyWithFamily: true },
  { name: "Me", title: "nav.me", screen: MeScreen },
];

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function Places() {
  const { familyEnabled } = useMe();
  return (
    <KnowsMyHealth>
      <Tab.Navigator
        // The Back button of an Android phone leads Home first, and out of the app from there.
        backBehavior="firstRoute"
        screenOptions={{ headerShown: false }}
        screenLayout={({ children }) => <AboveBar>{children}</AboveBar>}
        tabBar={(bar) => <PlacesBar {...bar} />}
      >
        {PLACES.filter((place) => familyEnabled || !place.onlyWithFamily).map(
          ({ name, title, screen }) => (
            <Tab.Screen
              key={name}
              name={name}
              component={screen}
              options={{ title: t("en", title) }}
            />
          ),
        )}
      </Tab.Navigator>
    </KnowsMyHealth>
  );
}

/**
 * Every screen of the features. Each has a route of its own, also if one component serves several
 * features, so that the title and the `params` are always those of the feature that was opened.
 */
const SCREENS = features.flatMap((feature) => {
  const { route, title, pageTitle = title, screen, params, more = [] } = feature;
  return [
    { route, title: pageTitle, screen, params, kind: kindOf(feature) },
    ...more.map((one) => ({ ...one, params: undefined, kind: undefined })),
  ];
});

/**
 * The five places, and over them every screen of the features. They are all beside each other,
 * so that any of them can be opened from anywhere, and Back leads to where the person was.
 */
export function MainNavigator() {
  return (
    <Stack.Navigator screenOptions={usePageOptions()}>
      <Stack.Screen name="Places" component={Places} options={{ headerShown: false }} />
      {SCREENS.map(({ route, title, screen, params, kind }) => (
        <Stack.Screen
          key={route}
          name={route}
          component={screen as ComponentType}
          initialParams={params}
          options={{ title: t("en", title) }}
          layout={({ children }) => (
            <Page title={t("en", title)} {...(kind && { kind })}>
              {children}
            </Page>
          )}
        />
      ))}
    </Stack.Navigator>
  );
}
