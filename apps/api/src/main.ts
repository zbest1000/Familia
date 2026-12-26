// MUST be the first import: starts the OTel SDK before any HTTP/Redis/PG
// modules load so auto-instrumentation can patch them. See
// packages/observability/src/init.ts.
import "@familia/observability/init";

import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import pino from "pino";

import { AppModule } from "./app.module";
import { configureApp } from "./configure-app";

const log = pino({ name: "api", level: process.env.LOG_LEVEL ?? "info" });

async function bootstrap() {
  const app = await NestFactory.create(AppModule.forEnvironment(), { bufferLogs: true });
  const port = Number.parseInt(process.env.PORT ?? "3000", 10);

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
