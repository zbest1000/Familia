// Rate limits, per client address and per route.
//
// The guard runs before AuthGuard, so it does not know the user yet. People who
// share an address (a home, a clinic) share these limits. The Ingress
// (deploy/k8s/60-ingress.yaml) also limits each address, over all routes.

import { Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

import type { Request } from "express";

/** Every route, unless it sets its own. */
export const GENERAL_RATE_LIMIT = { ttl: 60_000, limit: 300 };

/** Routes in AuthController, where each request may be a guess or an email. */
export const AUTH_RATE_LIMIT = { ttl: 60_000, limit: 10 };

@Injectable()
export class ClientAddressThrottlerGuard extends ThrottlerGuard {
  // `req.ip` follows TRUSTED_PROXY_HOPS, so a made-up X-Forwarded-For does not
  // give a client a fresh limit.
  protected override async getTracker(req: Request): Promise<string> {
    return req.ip ?? "unknown";
  }
}
