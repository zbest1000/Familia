// Runs one of our tools without its reports to its maker:
//
//   node ../../tools/no-reports.mjs expo start
//
// `EXPO_NO_TELEMETRY=1 expo start` in package.json would not work in a Windows shell,
// and Expo reports before it reads app.config.js. Next.js has the same in
// apps/web/next.config.mjs, which works however it is started.

import { spawn } from "node:child_process";

const [tool, ...args] = process.argv.slice(2);
const child = spawn(tool, args, {
  stdio: "inherit",
  shell: process.platform === "win32", // The tools are .cmd files there.
  env: {
    ...process.env,
    TURBO_TELEMETRY_DISABLED: "1",
    EXPO_NO_TELEMETRY: "1",
    CHECKPOINT_DISABLE: "1", // Prisma
  },
});

// Ctrl+C reaches the tool too. This waits for it to finish.
process.on("SIGINT", () => {});
process.on("SIGTERM", () => child.kill("SIGTERM"));
child.on("error", (err) => {
  console.error(`${tool} did not start: ${err.message}`);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
