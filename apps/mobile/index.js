// Expo entry. We use React Navigation (not expo-router) — see App.tsx.
import { registerRootComponent } from "expo";

import App from "./App";
import { registerWidgets } from "./src/widgets/register";

registerRootComponent(App);
// Android also runs this file when it wants a widget, without showing the app.
registerWidgets();
