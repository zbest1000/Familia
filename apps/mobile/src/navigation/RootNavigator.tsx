import { color } from "@familia/tokens";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { bootstrapSession, onAuthChange } from "../lib/api";
import { useFamilyEnabled } from "../lib/family-enabled";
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

  if (!hydrated) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: color.light.surface0,
        }}
      >
        <ActivityIndicator />
      </View>
    );
  }

  return signedIn ? <MainTabs /> : <AuthStack />;
}
