import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Many tests start a process, which is slow while other tests keep the processor busy.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    env: {
      // Otherwise the pictures in the tests depend on the fonts of the machine.
      FONTCONFIG_FILE: fileURLToPath(new URL("./tests/support/fonts/fonts.conf", import.meta.url)),
    },
  },
});
