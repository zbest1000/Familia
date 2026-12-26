// `pnpm dev`.

import { rmSync } from "node:fs";

// Set here because `NODE_ENV=… nest start` does not work in a Windows shell.
// Without it, the API expects live settings.
process.env.NODE_ENV ??= "development";

// Nest empties dist/ first. With this left over from an earlier build, the
// compiler thinks nothing has changed and writes nothing to start.
rmSync("tsconfig.build.tsbuildinfo", { force: true });

process.argv.push("start", "--watch");
await import("@nestjs/cli/bin/nest.js");
