import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    // The real one needs a phone, or Metro to compile it.
    alias: { "react-native": fileURLToPath(new URL("./tests/react-native.ts", import.meta.url)) },
  },
  test: { include: ["tests/**/*.test.{tsx,mjs}"] },
});
