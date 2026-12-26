// Runs Turborepo without its reports to its maker. `TURBO_TELEMETRY_DISABLED=1
// turbo …` in package.json would not work in a Windows shell.

process.env.TURBO_TELEMETRY_DISABLED = "1";
await import("turbo/bin/turbo");
