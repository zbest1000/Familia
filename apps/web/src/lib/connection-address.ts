import { requestProof } from "@/lib/request-proof";

/** The connection's own address, or null if preload.mjs did not add it to the request. */
export function connectionAddress(headers: Headers): string | null {
  const [proof, address] = (headers.get("x-familia-connection") ?? "").split(" ");
  return proof && proof === requestProof() && address ? address : null;
}
