import { NavigationContainer } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { Appearance } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { keepPage, pageInMemory } from "./src/lib/in-memory";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { theme } from "./src/navigation/theme";

// The app has light colors only. Without this, an Android phone in dark mode would draw its own
// parts, such as the text that is typed and the clock at the top, in white on white.
Appearance.setColorScheme("light");

export default function App() {
  return (
    <SafeAreaProvider>
      <NavigationContainer
        theme={theme}
        // The page that was open, if the phone draws the app anew.
        initialState={pageInMemory()}
        onStateChange={keepPage}
      >
        <RootNavigator />
        <StatusBar style="dark" />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
