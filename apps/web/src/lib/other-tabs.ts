// Tells this site's other tabs that someone signed in, up or out. They share the
// session cookie, so what they show may now belong to someone else.
//
// The message says only that something changed, never who it was about. Nothing is
// stored. A tab that misses it, because it was asleep, checks when it is looked at
// again, and the API refuses its requests until then.

const NAME = "session";

let channel: BroadcastChannel | null = null;

const open = () => (typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(NAME));

/** `signedOut`: someone chose to leave, unlike a session that ran out. */
type News = "changed" | "signedOut";

const listeners = new Set<(news: News) => void>();

/** After signing in, up or out. This tab does not get the message itself. */
export function tellOtherTabs(news: News = "changed"): void {
  const via = channel ?? open();
  via?.postMessage(news);
  if (via !== channel) via?.close();
}

function listen(): void {
  channel ??= open();
  if (!channel) return;
  channel.onmessage = ({ data }: MessageEvent<News>) => {
    for (const fn of [...listeners]) fn(data);
  };
}

function stop(): void {
  channel?.close();
  channel = null;
}

/** Calls `fn` when another tab signed someone in, up or out. */
export function onOtherTab(fn: (news: News) => void): () => void {
  if (listeners.size === 0) {
    listen();
    // Browsers do not keep a page for the Back button while it has an open channel.
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", listen);
  }
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (listeners.size > 0) return;
    window.removeEventListener("pagehide", stop);
    window.removeEventListener("pageshow", listen);
    stop();
  };
}
