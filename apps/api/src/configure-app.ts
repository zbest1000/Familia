import { ConfigService } from "@nestjs/config";
import helmet from "helmet";

import { ZodExceptionFilter } from "./common/exceptions.filter";

import type { INestApplication } from "@nestjs/common";

// HTTP setup shared by main.ts and the test app, so tests see the same headers
// and error responses as production.
export function configureApp(app: INestApplication, corsOrigins: string[]): void {
  app
    .getHttpAdapter()
    .getInstance()
    .set("trust proxy", trustedProxyHops(app.get(ConfigService)));
  app.use(helmet());
  app.useGlobalFilters(new ZodExceptionFilter());
  app.enableCors({
    origin: corsOrigins,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
    credentials: false,
    maxAge: 600,
  });
}

/**
 * How many proxies in front of the app may say who the client is, through
 * X-Forwarded-For. With 0, the default, the header is ignored: otherwise anyone
 * could avoid the rate limit by making up an address for each request.
 */
function trustedProxyHops(config: ConfigService): number {
  const value = config.get<string>("TRUSTED_PROXY_HOPS") || "0";
  if (!/^\d+$/.test(value)) {
    throw new Error("Refusing to start: TRUSTED_PROXY_HOPS must be a whole number");
  }
  return Number(value);
}
