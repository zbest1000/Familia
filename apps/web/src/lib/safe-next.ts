/**
 * Where to go after signing in: a page on this site, or /home. The browser's own
 * parser decides, because it also reads `/\evil.example` as another site. Signing up is
 * not a place to go to afterwards: it would say that this sign-up is over.
 */
export function safeNext(raw: string | null): string {
  const here = "http://this-site.invalid";
  if (!raw?.startsWith("/") || !URL.canParse(raw, here)) return "/home";
  const url = new URL(raw, here);
  // "/.//evil.example" stays on this site, but its path alone would not.
  if (url.origin !== here || url.pathname.startsWith("//")) return "/home";
  if (/^\/signup(\/|$)/.test(url.pathname)) return "/home";
  return url.pathname + url.search + url.hash;
}

/** `path`, which goes on to `next` later. */
export const withNext = (path: string, next: string) =>
  next === "/home" ? path : `${path}?next=${encodeURIComponent(next)}`;
