// MUST be the first import: starts the OTel SDK before any HTTP/Redis/PG
// modules load so auto-instrumentation can patch them. See
// packages/observability/src/init.ts.
import "@familia/observability/init";

import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import pino from "pino";

import { AppModule } from "./app.module";
import { logLevelSetting, wholeNumberSetting } from "./common/environment";
import { configureApp } from "./configure-app";

const log = pino({ name: "api" });

async function bootstrap() {
  log.level = logLevelSetting(process.env.LOG_LEVEL);
  const port = wholeNumberSetting(process.env.PORT, "PORT", {
    otherwise: 3000,
    min: 1,
    max: 65535,
  });
  const app = await NestFactory.create(AppModule.forEnvironment(), { bufferLogs: true });

  configureApp(app);

  // Graceful shutdown — see docs/16 §1.
  app.enableShutdownHooks();

  await app.listen(port, "0.0.0.0");
  log.info({ port }, "API listening");
}

bootstrap().catch((err) => {
  log.error({ err }, "API failed to start");
  process.exit(1);
});
