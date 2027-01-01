import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Some tests check hundreds of made-up cases. A busy CI machine needs more than five seconds.
    testTimeout: 30_000,
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: ["src/**/*.ts"],
      thresholds: {
        // Health data leaves and enters the app here — keep coverage tight.
        lines: 90,
        statements: 90,
        functions: 90,
        branches: 85,
      },
    },
  },
});
