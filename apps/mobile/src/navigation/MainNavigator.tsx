import { t, type CopyKey } from "@familia/copy";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useNavigation } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useMemo, type ComponentType, type ReactNode } from "react";
import { Platform, useWindowDimensions } from "react-native";

import { features, kindOf } from "../features";
import { KnowsMyHealth } from "../lib/my-health";
import { useMe } from "../lib/signed-in";
import { FamilyScreen } from "../screens/FamilyScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { AddScreen, MeScreen, RecordsScreen } from "../screens/PlaceScreens";
import { colors } from "../ui/looks";
import { Around } from "../ui/page";

import { AboveBar, PlacesBar } from "./PlacesBar";
import { theme } from "./theme";
import { useSaid } from "./use-said";

import type { Kind } from "../ui/Icon";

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

/** The title in the header grows with the text of the phone up to this. The page says it larger. */
const LARGEST_TITLE = 1.35;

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
 * Gives a page its title, which it writes itself. Only once that has moved away, it is in the
 * header, in the same words. A page that has a name for a title, of a record or a doctor, doesn't
 * give that, and the header says the title of the route.
 */
function Page({ title, kind, children }: { title: string; kind?: Kind; children: ReactNode }) {
  const navigation = useNavigation();
  const said = useSaid();
  const around = useMemo(
    () => ({
      title,
      kind,
      said,
      onUnderHeader: (gone: string | null) => navigation.setOptions({ headerTitle: gone ?? "" }),
    }),
    [title, kind, said, navigation],
  );
  return <Around value={around}>{children}</Around>;
}

/**
 * The five places, and over them every screen of the features. They are all beside each other,
 * so that any of them can be opened from anywhere, and Back leads to where the person was.
 */
export function MainNavigator() {
  const { fontScale } = useWindowDimensions();
  // An iPhone keeps it at one size. Android lets it grow until it doesn't fit any more.
  const grown = Platform.OS === "android" ? Math.max(1, fontScale / LARGEST_TITLE) : 1;
  return (
    <Stack.Navigator
      screenOptions={{
        headerTitle: "",
        headerTintColor: colors.text,
        headerTitleStyle: { ...theme.fonts.medium, fontSize: 17 / grown },
        headerBackButtonDisplayMode: "minimal",
        // The list of pages that an iPhone shows there would have no names.
        headerBackButtonMenuEnabled: false,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.page },
      }}
    >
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
