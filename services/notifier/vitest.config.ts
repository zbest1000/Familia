import { defineConfig } from "vitest/config";

export default defineConfig({
  // The tests start the real service, which is slow while other tests keep the processor busy.
  test: { testTimeout: 60_000 },
});
