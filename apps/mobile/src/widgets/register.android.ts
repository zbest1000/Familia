import { registerWidgetTaskHandler } from "react-native-android-widget";

import { drawOne, wasRemoved } from "./draw.android";

/**
 * Lets Android ask for a widget, also while the app is closed. It then runs index.js as for the app,
 * but shows no screen, so nobody is signed in and nothing is asked of the API.
 */
export const registerWidgets = (): void =>
  registerWidgetTaskHandler(async ({ widgetInfo, widgetAction, renderWidget }) => {
    if (widgetAction === "WIDGET_DELETED") await wasRemoved();
    // A press opens an address, and never comes here.
    else if (widgetAction !== "WIDGET_CLICK") await drawOne(widgetInfo, renderWidget);
  });
