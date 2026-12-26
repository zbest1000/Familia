import type { Prisma } from "@prisma/client";

/** The standard code belongs to the name, and nobody sees it when they change that. */
export const NO_CODE = { code: null, codeSystem: null };

/** Leaves out what was not sent, so that it stays as it is. */
export function stripUndef<T extends Record<string, unknown>>(obj: T): Prisma.JsonObject {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v;
  return out as Prisma.JsonObject;
}
