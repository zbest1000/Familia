// Request bodies that cannot be read: too large, broken or of the wrong kind. That
// is the sender's mistake, and anyone can make it. So it gets a 4xx, and no error in
// the log. The parsers' own texts can quote the body, so no answer repeats them.
//
// Errors are recognised where they arise, right behind the parser. Never do that in
// the exception filter: an error of our own can carry the same properties.

import { MOST_PACKET_REQUEST_BYTES } from "@familia/domain";
import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  type NestInterceptor,
  type Type,
} from "@nestjs/common";
import { FileInterceptor, type NestExpressApplication } from "@nestjs/platform-express";

import { refuseUnstorableText } from "./storable-text.pipe";

import type { NextFunction, Request, Response } from "express";

const PACKET_PATH = "/exports/doctor-packet";

function refused(status: number): HttpException {
  if (status === 413) return new HttpException({ error: "too_large" }, 413);
  if (status === 415) return new HttpException({ error: "unsupported_body" }, 415);
  return new HttpException({ error: "invalid_body" }, 400);
}

/**
 * Reads JSON and form bodies, as Nest would do later by itself. Call this after
 * every other middleware is in place.
 */
export function readBodies(app: NestExpressApplication): void {
  const reading = new WeakSet<Request>();
  app.use((req: Request, _res: Response, next: NextFunction) => {
    reading.add(req);
    next();
  });
  // This one names each item that was chosen. The parser after it leaves what is read alone.
  app.useBodyParser("json", {
    limit: MOST_PACKET_REQUEST_BYTES,
    type: (req) => (req as Request).path === PACKET_PATH && Boolean((req as Request).is("json")),
  });
  app.useBodyParser("json");
  app.useBodyParser("urlencoded", { extended: true });
  // Express knows by the four parameters that this one is for errors. It comes right
  // behind the parsers, so it sees theirs, and those from before `reading` was set.
  app.use((err: unknown, req: Request, _res: Response, next: NextFunction) => {
    const status = reading.has(req) ? parserStatus(err) : 500;
    next(status >= 400 && status < 500 ? refused(status) : err);
  });
}

/** The parser sets it on each error: 5xx if the fault is ours. */
function parserStatus(err: unknown): number {
  return err instanceof Error && "status" in err ? Number(err.status) : 500;
}

type UploadRequest = Request & { file?: { originalname: string; mimetype: string } };

/** Nest's FileInterceptor for one file in a form, with our answers. */
export function UploadInterceptor(
  field: string,
  options: Parameters<typeof FileInterceptor>[1],
): Type<NestInterceptor> {
  class Upload extends FileInterceptor(field, options) {
    override async intercept(context: ExecutionContext, next: CallHandler) {
      const req = context.switchToHttp().getRequest<UploadRequest>();
      // Otherwise the controller would run without a file.
      if (!req.is("multipart/form-data")) throw refused(400);
      let result;
      try {
        // This reads the form. The controller runs later, so its errors do not come here.
        result = await super.intercept(context, next);
      } catch (err) {
        throw uploadError(err);
      }
      // StorableTextPipe does not see the file.
      refuseUnstorableText([req.file?.originalname, req.file?.mimetype], field);
      return result;
    }
  }
  return Upload;
}

/**
 * What the form parser says in an error with no type, code or status: a content type
 * that it cannot read, and a sender that broke off. Compared exactly, and only here.
 * tests/upload-errors.test.ts fails if an update changes one.
 */
const FORM_PARSER_TEXTS = new Set([
  "Malformed content type",
  "Request aborted",
  "Request closed",
  "aborted",
]);

function uploadError(err: unknown): unknown {
  // Nest gives the parser's other errors their status.
  if (err instanceof HttpException) return refused(err.getStatus());
  // Anything else is a fault of ours, also if the sender broke off meanwhile.
  return err instanceof Error && FORM_PARSER_TEXTS.has(err.message) ? refused(400) : err;
}
