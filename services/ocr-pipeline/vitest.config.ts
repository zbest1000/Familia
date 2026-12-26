import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      // Otherwise the pictures in the tests depend on the fonts of the machine.
      FONTCONFIG_FILE: fileURLToPath(new URL("./tests/support/fonts/fonts.conf", import.meta.url)),
    },
  },
});
