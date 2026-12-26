import helmet from "helmet";

import { ZodExceptionFilter } from "./common/exceptions.filter";

import type { INestApplication } from "@nestjs/common";

// HTTP setup shared by main.ts and the test app, so tests see the same headers
// and error responses as production.
export function configureApp(app: INestApplication, corsOrigins: string[]): void {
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
