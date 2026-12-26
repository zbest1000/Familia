import { NextResponse, type NextRequest } from "next/server";

import { ARRIVED_WITH_HEADER } from "@/lib/api-proxy";

export const config = { matcher: "/api/:path*" };

/**
 * Lets the /api handler see who is connected. Next.js fills in X-Forwarded-For
 * with the connection's address, but only when the request has none. So this
 * moves the header that the request arrived with, which a visitor can make up.
 */
export function middleware(req: NextRequest): NextResponse {
  const headers = new Headers(req.headers);
  const arrivedWith = headers.get("x-forwarded-for");
  headers.delete("x-forwarded-for");
  headers.delete(ARRIVED_WITH_HEADER);
  if (arrivedWith) headers.set(ARRIVED_WITH_HEADER, arrivedWith);
  return NextResponse.next({ request: { headers } });
}
