import { ConfigService } from "@nestjs/config";
import helmet from "helmet";

import { checkFieldKeys, checkPublicSettings, secretSetting } from "./common/environment";
import { ZodExceptionFilter } from "./common/exceptions.filter";
import { readBodies } from "./common/refused-body";
import { StorableTextPipe } from "./common/storable-text.pipe";
import { webOrigins } from "./common/web-origins";
import { trustWebProxy } from "./common/web-proxy";

import type { INestApplication } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { NextFunction, Request, Response } from "express";

// HTTP setup shared by main.ts and the test app, so tests see the same headers
// and error responses as production.
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);
  checkFieldKeys(config);
  checkPublicSettings(config);
  app.getHttpAdapter().getInstance().set("trust proxy", trustedProxyHops(config));
  app.use(trustWebProxy(secretSetting(config, "WEB_PROXY_SECRET")));
  app.use(helmet());
  app.use(keepNoCopies);
  app.useGlobalFilters(new ZodExceptionFilter());
  app.useGlobalPipes(new StorableTextPipe());
  app.enableCors({
    origin: webOrigins(config),
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
    credentials: false,
    maxAge: 600,
  });
  readBodies(app as NestExpressApplication);
}

/** Responses hold health data, so no browser or proxy may store them. */
function keepNoCopies(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("Cache-Control", "no-store");
  next();
}

/**
 * How many proxies in front of the app may say who the client is, through
 * X-Forwarded-For. With 0, the default, the header is ignored: otherwise anyone
 * could avoid the rate limit by making up an address for each request.
 *
 * This counts the way that phones take. Do not count the web server: see
 * common/web-proxy.ts.
 */
function trustedProxyHops(config: ConfigService): number {
  const value = config.get<string>("TRUSTED_PROXY_HOPS") || "0";
  if (!/^\d+$/.test(value)) {
    throw new Error("Refusing to start: TRUSTED_PROXY_HOPS must be a whole number");
  }
  return Number(value);
}
