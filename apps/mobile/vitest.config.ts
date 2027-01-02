import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const standIn = (file: string) => fileURLToPath(new URL(`./tests/${file}`, import.meta.url));

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    // The real ones need a phone, or Metro to compile them.
    alias: {
      "react-native": standIn("react-native.ts"),
      "react-native-safe-area-context": standIn("safe-area.tsx"),
      "react-native-svg": standIn("svg.tsx"),
      expo: standIn("expo.ts"),
      "expo-camera": standIn("camera.tsx"),
      "expo-crypto": standIn("crypto.ts"),
      "expo-secure-store": standIn("secure-store.ts"),
      "expo-local-authentication": standIn("local-authentication.ts"),
      "expo-status-bar": standIn("status-bar.ts"),
      "expo-document-picker": standIn("files.ts"),
      "expo-file-system": standIn("files.ts"),
      "expo-image-picker": standIn("files.ts"),
      "expo-sharing": standIn("sharing.ts"),
      "expo-notifications": standIn("notifications.ts"),
      "react-native-android-widget": standIn("android-widget.ts"),
      "@react-navigation/native": standIn("navigation.tsx"),
      "@react-navigation/native-stack": standIn("navigation.tsx"),
      "@react-navigation/bottom-tabs": standIn("navigation.tsx"),
    },
  },
  // A test that draws a whole month at many sizes takes seconds on a busy CI machine. One that
  // runs out of time also leaves its screen behind, and every test after it fails with it.
  test: {
    include: ["tests/**/*.test.{tsx,mjs}"],
    setupFiles: ["./tests/like-the-phone.ts"],
    testTimeout: 30_000,
  },
});
