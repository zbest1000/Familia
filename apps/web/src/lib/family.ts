import { familyEnabled } from "@familia/domain";

import { safeNext } from "@/lib/safe-next";

/**
 * Whether family features are on. For the server only: the browser has no
 * settings, so a page gets it from its layout, through useSession().
 */
export const familyOn = (env: NodeJS.ProcessEnv = process.env) => familyEnabled(env.FAMILY_ENABLED);

/** The pages in src/app/(app)/(gated), with everything below them. */
const FAMILY_PAGES = ["/family", "/inbox"];

/** Whether a request is for one of them. preload.mjs says which page it is for. */
export function isFamilyPage(headers: { get(name: string): string | null }): boolean {
  const path = headers.get("x-familia-path") ?? "";
  return FAMILY_PAGES.some((page) => path === page || path.startsWith(`${page}/`));
}

/** Where a request wants to go afterwards. preload.mjs says that too. */
export const nextOf = (headers: { get(name: string): string | null }): string =>
  safeNext(new URLSearchParams(headers.get("x-familia-query") ?? "").get("next"));
