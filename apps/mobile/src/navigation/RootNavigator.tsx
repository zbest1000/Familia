import { t } from "@familia/copy";
import { color } from "@familia/tokens";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { useAccount } from "../lib/account";
import { bootstrapSession, onAuthChange } from "../lib/api";
import { useFamilyEnabled } from "../lib/family-enabled";
import { AccountNotReadyScreen, AccountUnknownScreen } from "../screens/AccountScreen";
import { FamilyScreen } from "../screens/FamilyScreen";
import { HealthScreen } from "../screens/HealthScreen";
import { HomeScreen } from "../screens/HomeScreen";
import { InsightsScreen } from "../screens/InsightsScreen";
import { SettingsScreen } from "../screens/SettingsScreen";

import { AuthStack } from "./AuthStack";

// The tabs of docs/02 §2. Family is there unless the server has no family features.

const Tab = createBottomTabNavigator();

function MainTabs() {
  const family = useFamilyEnabled();

  return (
    <Tab.Navigator
      // Also when the app opens, on the first tab.
      screenListeners={{ focus: () => void family.ask() }}
      screenOptions={{
        headerStyle: { backgroundColor: color.light.surface0 },
        headerTitleStyle: { color: color.light.textPrimary },
        tabBarActiveTintColor: color.light.textPrimary,
        tabBarInactiveTintColor: color.light.textSecondary,
        tabBarStyle: { backgroundColor: color.light.surface0 },
      }}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Health" component={HealthScreen} />
      {family.shown ? <Tab.Screen name="Family" component={FamilyScreen} /> : null}
      <Tab.Screen name="Insights" component={InsightsScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

/**
 * The tabs, for an account that is ready. Anything else takes their place, so that nothing
 * of them stays on the screen or in memory.
 */
function SignedIn() {
  const { view, check } = useAccount();
  if (view.is === "loading") return <Loading />;
  if (view.is === "failed") return <AccountUnknownScreen why={view.why} check={check} />;
  if (view.state === "ready") return <MainTabs />;
  return <AccountNotReadyScreen state={view.state} check={check} />;
}

function Loading() {
  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: color.light.surface0,
      }}
    >
      <ActivityIndicator accessibilityLabel={t("en", "state.loading")} />
    </View>
  );
}

export function RootNavigator() {
  const [hydrated, setHydrated] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    void (async () => {
      const { accessToken } = await bootstrapSession();
      setSignedIn(Boolean(accessToken));
      setHydrated(true);
    })();
    const unsub = onAuthChange((token) => setSignedIn(Boolean(token)));
    return () => unsub();
  }, []);

  if (!hydrated) return <Loading />;
  return signedIn ? <SignedIn /> : <AuthStack />;
}
