// Web visitors reach the API through the Next.js server, and phones reach it
// directly, with a different number of proxies on the way. So TRUSTED_PROXY_HOPS
// describes only the direct way. The Next.js server works out its visitor's
// address itself and sends it here, with a secret that proves who is asking.
//
// The sender is apps/web/src/app/api/[...path]/route.ts.

import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

import { Logger } from "@nestjs/common";

import type { NextFunction, Request, Response } from "express";

const ADDRESS_HEADER = "x-familia-client-address";
const PROXY_PROOF_HEADER = "x-familia-proxy-secret";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Makes `req.ip` the visitor's address when the web server vouches for it. */
export function trustWebProxy(secret: string) {
  const log = new Logger("WebProxy");
  const expected = digest(secret);
  let warned = false;

  return (req: Request, _res: Response, next: NextFunction): void => {
    const given = req.get(PROXY_PROOF_HEADER);
    const address = req.get(ADDRESS_HEADER) ?? "";
    // Nothing later may read or log them.
    delete req.headers[PROXY_PROOF_HEADER];
    delete req.headers[ADDRESS_HEADER];

    if (given !== undefined) {
      if (timingSafeEqual(digest(given), expected)) {
        if (isIP(address)) Object.defineProperty(req, "ip", { value: address });
      } else if (!warned) {
        warned = true;
        log.warn(
          "a request had the wrong WEB_PROXY_SECRET. If the web server has another value, " +
            "all its visitors share one rate limit",
        );
      }
    }
    next();
  };
}
