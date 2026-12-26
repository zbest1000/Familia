import { randomUUID } from "node:crypto";
import { constants } from "node:os";

import {
  Catch,
  type ArgumentsHost,
  type ExceptionFilter,
  HttpException,
  Logger,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

import type { Request, Response } from "express";

// Prisma 5's text for the one P2028 that comes before a transaction starts. The
// others can come after the change was saved, or from a mistake in our own code.
const NOT_STARTED = "Unable to start a transaction in the given time.";

@Catch()
export class ZodExceptionFilter implements ExceptionFilter {
  private readonly log = new Logger("Errors");

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();

    if (exception instanceof ZodError) {
      res.status(400).json({
        error: "validation_error",
        issues: exception.issues,
      });
      return;
    }

    if (exception instanceof HttpException) {
      res.status(exception.getStatus()).json(exception.getResponse());
      return;
    }

    const busy = noFreeConnection(exception);
    const status = busy ? 503 : 500;
    // Our own ID, because a caller could put anything in theirs.
    const id = randomUUID();
    res.setHeader("X-Request-Id", id);
    this.log.error(
      `request failed: status=${status} class=${className(exception)} code=${errorCode(exception)} ` +
        `request=${id} route=${routePattern(ctx.getRequest<Request>())}`,
    );
    // Default: don't leak internals.
    res.status(status).json({ error: busy ? "try_again" : "internal_error" });
  }
}

/** Whether the database had no free connection, so that the query never ran. */
function noFreeConnection(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return false;
  return err.code === "P2024" || (err.code === "P2028" && err.meta?.error === NOT_STARTED);
}

// What follows goes into the log. An error's message, stack, name and meta can hold
// a person's data, so nothing here may come from them.

/** From the code that made the error, not from its own properties. */
function className(err: unknown): string {
  if (!(err instanceof Error)) return "none";
  const made = Object.getPrototypeOf(err) as Error;
  return made.constructor.name || "unnamed";
}

/** Only codes that are Prisma's or the operating system's. */
function errorCode(err: unknown): string {
  if (err instanceof Prisma.PrismaClientKnownRequestError) return err.code;
  if (err instanceof Prisma.PrismaClientInitializationError) return err.errorCode ?? "none";
  const code = err instanceof Error && "code" in err ? err.code : null;
  return typeof code === "string" && Object.hasOwn(constants.errno, code) ? code : "none";
}

/** Such as "PATCH /health/conditions/:id", without the values in the address. */
function routePattern(req: Request): string {
  const route = req.route as { path?: unknown } | undefined;
  return `${req.method} ${typeof route?.path === "string" ? route.path : "(no route)"}`;
}
