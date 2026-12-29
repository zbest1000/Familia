import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Some tests check hundreds of made-up cases. A busy CI machine needs more than five seconds.
    testTimeout: 30_000,
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
  },
});
