// Rate limits, per client network and per route.
//
// The guard runs before AuthGuard, so it does not know the user yet. People who
// share an address (a home, a clinic) share these limits. The Ingress
// (deploy/k8s/60-ingress.yaml) also limits each address, over all routes.

import { isIPv6 } from "node:net";

import { Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

import type { Request } from "express";

/** Every route, unless it sets its own. */
export const GENERAL_RATE_LIMIT = { ttl: 60_000, limit: 300 };

/** Routes that sign people up or in, where each request may be a guess or an email. */
export const AUTH_RATE_LIMIT = { ttl: 60_000, limit: 10 };

/**
 * Who shares a limit: an IPv4 address, or an IPv6 /64 network. One home or phone
 * gets a whole /64 and can use any address in it.
 */
export function clientNetwork(address: string | undefined): string {
  const [ip = ""] = (address ?? "").split("%");
  if (!isIPv6(ip)) return ip || "unknown";

  // URL writes every form the same way: lower case hex, at most one "::".
  const [head = "", tail] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const groups = [...start, ...Array<string>(8 - start.length - end.length).fill("0"), ...end];

  // An IPv4 client on an IPv6 socket: ::ffff:a.b.c.d
  if (groups.slice(0, 6).join(":") === "0:0:0:0:0:ffff") {
    const bytes = groups.slice(6).flatMap((g) => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255]);
    return bytes.join(".");
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}

@Injectable()
export class ClientAddressThrottlerGuard extends ThrottlerGuard {
  // `req.ip` follows TRUSTED_PROXY_HOPS, so a made-up X-Forwarded-For does not
  // give a client a fresh limit.
  protected override async getTracker(req: Request): Promise<string> {
    return clientNetwork(req.ip);
  }
}
