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
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const port = Number.parseInt(process.env.PORT ?? "3000", 10);

  // CORS — explicit allowlist driven by env. Defaults are local dev origins.
  const origins = (process.env.WEB_ORIGINS ?? "http://localhost:3001,http://127.0.0.1:3001")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  configureApp(app, origins);

  // Graceful shutdown — see docs/16 §1.
  app.enableShutdownHooks();

  await app.listen(port, "0.0.0.0");
  log.info({ port, corsOrigins: origins }, "FAMILIA API listening");
}

bootstrap().catch((err) => {
  log.error({ err }, "API failed to start");
  process.exit(1);
});
