/** What Next.js calls the parts of a page that it asks for when a link is followed. */
const PART = "text/x-component";

/** A page as the browser's history has it. */
export type Shown = { href: string; state: unknown };

const isForPage = (init?: RequestInit) => {
  const headers = new Headers(init?.headers);
  // Not one that is fetched in case they follow the link.
  return headers.has("rsc") && !headers.has("next-router-prefetch");
};

/**
 * If another page can't be fetched, Next.js has the browser open it. While something is typed
 * the browser asks first, and if the person stays, Next.js is left between the two pages. It
 * then sometimes draws an empty one, without the form, because React gives it the answer to the
 * failed request where it wants to wait for good. And the link does nothing any more, also with
 * a connection.
 *
 * So Next.js doesn't hear of the failure. The browser opens the page just the same, and for
 * Next.js the request takes until the person follows another link, which ends it.
 *
 * With the Back button the address has changed already, and Next.js would draw nothing at all
 * until it has the page. So it first goes back to where it was.
 *
 * `shown` gives the page that is on the screen. Returns what undoes all this.
 */
export function openFailedPagesInBrowser(shown: () => Shown | null): () => void {
  const real = window.fetch;
  let last = 0;
  const ours: typeof fetch = async (input, init) => {
    if (!isForPage(init)) return real(input, init);
    const mine = ++last;
    const answer = real(input, init);
    const res = await answer.catch(() => null);
    if (res?.ok && res.headers.get("content-type")?.startsWith(PART)) return res;
    // They have followed another link since, or are leaving. Next.js ignores this one then.
    if (mine !== last || init?.signal?.aborted) return answer;
    const page = new URL(input instanceof Request ? input.url : input, window.location.href);
    page.searchParams.delete("_rsc");
    const now = shown();
    if (now && new URL(now.href).pathname !== window.location.pathname) {
      window.history.pushState(now.state, "", now.href);
      window.dispatchEvent(new PopStateEvent("popstate", { state: now.state }));
    }
    window.location.assign(page);
    return new Promise<never>(() => undefined);
  };
  window.fetch = ours;
  return () => {
    if (window.fetch === ours) window.fetch = real;
  };
}
