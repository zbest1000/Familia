import { requestProof } from "@/lib/request-proof";

/**
 * Stops a page whose response has no Content-Security-Policy. preload.mjs sets the
 * policy, and only then adds this header. The root layout calls this, so that a
 * mistake there, or a change in Next.js, breaks the site and does not leave it open.
 */
export function requirePagePolicy(headers: { get(name: string): string | null }): void {
  const proof = requestProof();
  if (!proof || headers.get("x-familia-policy") !== proof) {
    throw new Error("this response has no Content-Security-Policy");
  }
}
