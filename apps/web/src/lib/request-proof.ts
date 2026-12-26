/**
 * The value that preload.mjs puts in the headers it adds to a request, new for
 * each start of the server. Undefined if preload.mjs did not run.
 */
export const requestProof = (): string | undefined =>
  (globalThis as { familiaRequestProof?: string }).familiaRequestProof;
