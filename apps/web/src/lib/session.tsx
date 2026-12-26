"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { api, onRefused, pagePerson, setPagePerson } from "@/lib/api";
import { LoadFailed } from "@/lib/load-failed";
import { onOtherTab, tellOtherTabs } from "@/lib/other-tabs";

import type { User } from "@familia/domain";

type Session = {
  user: User;
  /** Whether this site has family features. */
  familyEnabled: boolean;
  /** Signs out and leaves. False if it failed, and the person is still signed in. */
  signOut: () => Promise<boolean>;
};

const SessionContext = createContext<Session | null>(null);

/** Only inside RequireSession, so in every page under (app) and (gated). */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs RequireSession around it");
  return session;
}

/** Everything but a person shows nothing about anyone. */
type View =
  | { is: "loading" | "failed" | "signedOut" }
  /** To a new page, so that nothing of this one is left in memory. */
  | { is: "leaving"; to: string }
  /** The page was opened for one person, and another one is signed in. */
  | { is: "other" }
  | { is: "person"; user: User };

/**
 * Who a page is for. A page belongs to the person who was signed in when it was opened.
 * It empties itself as soon as that may have changed:
 *
 * - The API refuses a request, because nobody is signed in, or someone else.
 * - Another tab says that someone signed in, up or out.
 * - The page is left. Browsers keep pages for the Back button as they were, with all
 *   their data, so coming back starts with a new check too.
 *
 * It also checks when it is looked at again. What was typed goes with the page, because
 * it must neither be saved for the next person nor be shown to them.
 *
 * `onSignedOut` decides what happens when nobody is signed in.
 */
function usePagePerson(onSignedOut: (was: { signedIn: boolean }) => View) {
  const [view, setView] = useState<View>({ is: "loading" });
  // Answers to anything that was asked before the last change are of no interest.
  const turn = useRef(0);

  // Several requests can be refused together, but only the first may leave.
  const leaving = useRef(false);

  /** At once: until the page is drawn again, someone could read or send what is there. */
  const become = useCallback((next: View) => {
    if (leaving.current) return;
    turn.current++;
    flushSync(() => setView(next));
    if (next.is !== "leaving") return;
    leaving.current = true;
    window.location.replace(next.to);
  }, []);

  /** Asks who is signed in. Someone who is still there keeps the page as it is. */
  const check = useCallback(async () => {
    if (leaving.current) return;
    const mine = turn.current;
    const user = await api.me().catch(() => null);
    if (mine !== turn.current) return;
    if (user) {
      setPagePerson(user.id);
      setView((now) => (now.is === "person" ? now : { is: "person", user }));
    } else {
      // Without an answer, a page that shows something goes on as it is.
      setView((now) => (now.is === "loading" ? { is: "failed" } : now));
    }
  }, []);

  const startAgain = useCallback(() => {
    become({ is: "loading" });
    void check();
  }, [become, check]);

  useEffect(() => {
    const stops = [
      onRefused({
        onSignedOut: ({ sessionEnded }) => {
          const signedIn = sessionEnded || pagePerson() !== null;
          setPagePerson(null);
          become(onSignedOut({ signedIn }));
        },
        onOtherPerson: () => become({ is: "other" }),
      }),
      onOtherTab(startAgain),
    ];
    const onHide = (e: PageTransitionEvent) => {
      if (e.persisted) become({ is: "loading" });
    };
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      leaving.current = false;
      startAgain();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    document.addEventListener("visibilitychange", onVisible);
    void check();
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
      document.removeEventListener("visibilitychange", onVisible);
      for (const stop of stops) stop();
    };
  }, [become, check, onSignedOut, startAgain]);

  return { view, become, startAgain };
}

function toSignIn({ signedIn }: { signedIn: boolean }): View {
  const query = new URLSearchParams({
    next: window.location.pathname + window.location.search,
  });
  if (signedIn) query.set("reason", "signed-out");
  return { is: "leaving", to: `/signin?${query}` };
}

/**
 * Shows a page only to someone who is signed in. Anyone else goes to the sign-in
 * page once, now or as soon as any later request finds that the session ended,
 * and comes back here afterwards. Pages need no check of their own.
 */
export function RequireSession({
  familyEnabled,
  children,
}: {
  familyEnabled: boolean;
  children: ReactNode;
}) {
  const { view, become, startAgain } = usePagePerson(toSignIn);

  const signOut = useCallback(async () => {
    try {
      await api.webSignout();
    } catch {
      return false;
    }
    tellOtherTabs();
    become({ is: "leaving", to: "/signin" });
    return true;
  }, [become]);

  if (view.is === "person") {
    const { user } = view;
    return <SessionContext value={{ user, familyEnabled, signOut }}>{children}</SessionContext>;
  }
  return <NoPerson view={view} onRetry={startAgain} />;
}

/**
 * For a page that is also there for someone who is not signed in. `children` gets
 * whether someone is, and starts afresh when that changes.
 */
export function WithOrWithoutSession({ children }: { children: (signedIn: boolean) => ReactNode }) {
  const { view, startAgain } = usePagePerson(stay);
  if (view.is === "person") return <Fragment key="in">{children(true)}</Fragment>;
  if (view.is === "signedOut") return <Fragment key="out">{children(false)}</Fragment>;
  return <NoPerson view={view} onRetry={startAgain} />;
}

const stay = (): View => ({ is: "signedOut" });

function NoPerson({ view, onRetry }: { view: View; onRetry: () => void }) {
  if (view.is === "leaving") return null;
  if (view.is === "other") return <OtherPerson />;
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      {view.is === "failed" ? (
        <LoadFailed message={t("en", "session.loadFailed")} onRetry={onRetry} />
      ) : (
        <Text emphasis="secondary">{t("en", "state.loading")}</Text>
      )}
    </main>
  );
}

function OtherPerson() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <div role="alert">
        <Heading level={1} ref={heading} tabIndex={-1} className="outline-none">
          {t("en", "session.otherTitle")}
        </Heading>
        <Text emphasis="secondary" className="mt-4">
          {t("en", "session.other")}
        </Text>
      </div>
      <Card className="mt-6 flex flex-col items-start gap-4">
        {/* New pages, for whoever is signed in then. */}
        <a
          href="/home"
          className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white"
        >
          {t("en", "page.goHome")}
        </a>
        <a href="/signin" className="text-sm underline">
          {t("en", "session.otherSignIn")}
        </a>
      </Card>
    </main>
  );
}

/**
 * Around the forms for signing in and up. What was typed there is about a person too,
 * so it goes when someone signs in, up or out in another tab, and when the page is left.
 */
export function EmptiedForm({ children }: { children: ReactNode }) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const empty = () => flushSync(() => setTurn((n) => n + 1));
    const onHide = (e: PageTransitionEvent) => {
      if (e.persisted) empty();
    };
    const stop = onOtherTab(empty);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      stop();
    };
  }, []);
  return <Fragment key={turn}>{children}</Fragment>;
}

/** After signing in or up here: the other tabs hear of it, and this one starts anew. */
export function goOnSignedIn(next: string): void {
  tellOtherTabs();
  window.location.assign(next);
}

/** Earlier versions of the site kept sign-in tokens in browser storage. */
export function RemoveOldTokens() {
  useEffect(() => {
    for (const area of ["localStorage", "sessionStorage"] as const) {
      try {
        // eslint-disable-next-line security/detect-object-injection -- a fixed set of keys
        const storage = window[area];
        for (const key of Object.keys(storage)) {
          if (key.startsWith("familia.")) storage.removeItem(key);
        }
      } catch {
        // Storage is blocked, so nothing was kept there.
      }
    }
  }, []);
  return null;
}
