import { Catch, type ArgumentsHost, type ExceptionFilter, HttpException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

import type { Response } from "express";

// Prisma waited too long for a free connection, or a transaction ran out of time
// and was undone. Either way nothing was changed.
const BUSY = ["P2024", "P2028"];

@Catch()
export class ZodExceptionFilter implements ExceptionFilter {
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

    if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      BUSY.includes(exception.code)
    ) {
      res.status(503).json({ error: "try_again" });
      return;
    }

    // Default: don't leak internals.
    res.status(500).json({ error: "internal_error" });
  }
}
