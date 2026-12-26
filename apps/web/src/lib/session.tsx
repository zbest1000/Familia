"use client";

import { t } from "@familia/copy";
import { Card, Text } from "@familia/ui-web";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { api, onUnauthorized } from "@/lib/api";
import { useRefocus } from "@/lib/refocus";

import type { User } from "@familia/domain";

type Session = {
  user: User;
  /** Signs out and leaves. False if it failed, and the person is still signed in. */
  signOut: () => Promise<boolean>;
};

const SessionContext = createContext<Session | null>(null);

/** Only inside RequireSession, so in every page under (app). */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs RequireSession around it");
  return session;
}

/**
 * Shows a page only to someone who is signed in. Anyone else goes to the sign-in
 * page once, now or as soon as any later request finds that the session ended,
 * and comes back here afterwards. Pages need no check of their own.
 *
 * Browsers keep pages for the Back button as they were, with all their data. So a
 * page is emptied when it is left, and coming back to it starts with a new check.
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [failed, setFailed] = useState(false);
  // Several requests can fail together, but only the first may leave.
  const leaving = useRef(false);
  const [hidden, setHidden] = useState(false);
  const { area, refocus } = useRefocus<HTMLElement>();

  const leave = useCallback(
    (to: string) => {
      if (leaving.current) return;
      leaving.current = true;
      setHidden(true);
      router.replace(to);
    },
    [router],
  );

  const load = useCallback(async () => {
    setFailed(false);
    await api.me().then(setUser, () => setFailed(true));
  }, []);

  useEffect(() => {
    const stop = onUnauthorized(({ sessionEnded }) => {
      const query = new URLSearchParams({
        next: window.location.pathname + window.location.search,
      });
      if (sessionEnded) query.set("reason", "signed-out");
      leave(`/signin?${query}`);
    });
    const onHide = (e: PageTransitionEvent) => {
      // At once: the browser keeps the page as it is when this returns.
      if (e.persisted) flushSync(() => setUser(null));
    };
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      leaving.current = false;
      setHidden(false);
      void load();
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    void load();
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
      stop();
    };
  }, [leave, load]);

  const signOut = useCallback(async () => {
    try {
      await api.webSignout();
    } catch {
      return false;
    }
    leave("/signin");
    return true;
  }, [leave]);

  if (hidden) return null;
  if (user) return <SessionContext value={{ user, signOut }}>{children}</SessionContext>;
  return (
    <main ref={area} className="mx-auto max-w-3xl px-4 py-8">
      {failed ? (
        <Card>
          <Text role="alert" emphasis="secondary">
            {t("en", "session.loadFailed")}
          </Text>
          <button
            type="button"
            data-focus
            onClick={() => void load().then(() => refocus())}
            className="mt-3 py-1 text-sm underline"
          >
            {t("en", "action.tryAgain")}
          </button>
        </Card>
      ) : (
        <Text emphasis="secondary">{t("en", "state.loading")}</Text>
      )}
    </main>
  );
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
