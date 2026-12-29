import { t, type CopyKey } from "@familia/copy";
import { ink } from "@familia/tokens";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { features } from "../features";
import { useMe } from "../lib/signed-in";
import { FamilyScreen } from "../screens/FamilyScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { AddScreen, MeScreen, RecordsScreen } from "../screens/PlaceScreens";
import { Icon, ICONS } from "../ui/Icon";

import { theme } from "./theme";

import type { ComponentType } from "react";

type PlaceTab = {
  name: string;
  title: CopyKey;
  icon: keyof typeof ICONS;
  screen: ComponentType;
  onlyWithFamily?: boolean;
};

/** The same five places as at the bottom of the website. */
const PLACES: PlaceTab[] = [
  { name: "Home", title: "nav.home", icon: "home", screen: HomeScreen },
  { name: "Records", title: "nav.records", icon: "records", screen: RecordsScreen },
  { name: "Add", title: "nav.add", icon: "add", screen: AddScreen },
  {
    name: "Family",
    title: "nav.family",
    icon: "family",
    screen: FamilyScreen,
    onlyWithFamily: true,
  },
  { name: "Me", title: "nav.me", icon: "me", screen: MeScreen },
];

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function Places() {
  const { familyEnabled } = useMe();
  const { fontScale } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tab.Navigator
      // The Back button of an Android phone leads Home first, and out of the app from there.
      backBehavior="firstRoute"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: ink[900],
        tabBarInactiveTintColor: ink[700],
        tabBarLabelPosition: "below-icon",
        tabBarLabelStyle: styles.label,
        // It grows with the text of the phone, which would not fit otherwise.
        tabBarStyle: [styles.bar, { height: 48 + 18 * Math.max(1, fontScale) + bottom }],
        // It would sit on top of the keyboard there, and take the room of the form.
        tabBarHideOnKeyboard: Platform.OS === "android",
      }}
    >
      {PLACES.filter((place) => familyEnabled || !place.onlyWithFamily).map(
        ({ name, title, icon, screen }) => (
          <Tab.Screen
            key={name}
            name={name}
            component={screen}
            options={{
              title: t("en", title),
              tabBarIcon: ({ focused }) => (
                <TabIcon icon={icon} isHere={focused} standsOut={name === "Add"} />
              ),
            }}
          />
        ),
      )}
    </Tab.Navigator>
  );
}

function TabIcon({
  icon,
  isHere,
  standsOut,
}: {
  icon: keyof typeof ICONS;
  isHere: boolean;
  /** To add something is what people come for. */
  standsOut: boolean;
}) {
  return (
    <View style={[styles.icon, isHere && styles.here, standsOut && styles.standsOut]}>
      {/* eslint-disable-next-line security/detect-object-injection -- one of our own names */}
      <Icon lines={ICONS[icon]} color={standsOut ? "#FFFFFF" : ink[900]} />
    </View>
  );
}

/**
 * Every screen of the features. Each has a route of its own, also if one component serves several
 * features, so that the title and the `params` are always those of the feature that was opened.
 */
const SCREENS = features.flatMap(({ route, title, screen, params, more = [] }) => [
  { route, title, screen, params },
  ...more.map((one) => ({ ...one, params: undefined })),
]);

/**
 * The five places, and over them every screen of the features. They are all beside each other,
 * so that any of them can be opened from anywhere, and Back leads to where the person was.
 */
export function MainNavigator() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerTintColor: ink[900],
        headerTitleStyle: { ...theme.fonts.medium, fontSize: 17 },
        headerBackButtonDisplayMode: "minimal",
        headerShadowVisible: false,
        contentStyle: styles.page,
      }}
    >
      <Stack.Screen name="Places" component={Places} options={{ headerShown: false }} />
      {SCREENS.map(({ route, title, screen, params }) => (
        <Stack.Screen
          key={route}
          name={route}
          component={screen as ComponentType}
          initialParams={params}
          options={{ title: t("en", title) }}
        />
      ))}
    </Stack.Navigator>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: "#FFFFFF" },
  bar: { backgroundColor: "#FFFFFF", borderTopColor: ink[200] },
  label: { fontSize: 12 },
  icon: {
    width: 48,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  here: { backgroundColor: ink[200] },
  standsOut: { backgroundColor: ink[900] },
});
