"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { openFailedPagesInBrowser, type Shown } from "@/lib/failed-pages";

/** What was typed and not saved, by the key of its form. Only what differs from empty. */
type Typed = ReadonlyMap<string, unknown>;
type Store = {
  typed: Typed;
  put: (key: string, value: unknown) => void;
  drop: (key: string) => void;
  /** What there is now, also for code that began before the last change. */
  latest: (key: string) => unknown;
};

const DraftsContext = createContext<Store | null>(null);

/**
 * Keeps what someone typed while they look at other pages. It is about their health, so it
 * is only in the memory of this tab. Never put it in browser storage or in an address.
 *
 * It has to be inside RequireSession, which takes away everything inside it when the
 * person signs out, the session ends, someone else signs in, or the browser keeps the page
 * for the Back button. So a draft never outlives the person's turn at this tab.
 */
export function Drafts({ children }: { children: ReactNode }) {
  const [typed, setTyped] = useState<Typed>(new Map());
  const now = useRef(typed);

  const change = useCallback((next: Typed) => {
    now.current = next;
    setTyped(next);
  }, []);
  const put = useCallback(
    (key: string, value: unknown) => change(new Map(now.current).set(key, value)),
    [change],
  );
  const drop = useCallback(
    (key: string) => {
      if (!now.current.has(key)) return;
      const rest = new Map(now.current);
      rest.delete(key);
      change(rest);
    },
    [change],
  );
  const latest = useCallback((key: string) => now.current.get(key), []);

  // Changes only once the page is on the screen.
  const pathname = usePathname();
  const shown = useRef<Shown | null>(null);
  useEffect(() => {
    shown.current = { href: window.location.href, state: window.history.state };
  }, [pathname]);

  const unsaved = typed.size > 0;
  // A layout effect, because it must be over before RequireSession leaves for the sign-in
  // page: a question there would keep the page for whoever comes next.
  useLayoutEffect(() => {
    if (!unsaved) return;
    let toOtherApp = -Infinity;
    const ask = (e: BeforeUnloadEvent) => {
      if (performance.now() - toOtherApp > 1_000) e.preventDefault();
    };
    // Writing to support opens the mail app, and the page stays. The browser asks even so.
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element && e.target.closest("a");
      if (link && !/^https?:$/.test(link.protocol)) toOtherApp = performance.now();
    };
    window.addEventListener("beforeunload", ask);
    window.addEventListener("click", onClick, true);
    const undo = openFailedPagesInBrowser(() => shown.current);
    return () => {
      undo();
      window.removeEventListener("beforeunload", ask);
      window.removeEventListener("click", onClick, true);
    };
  }, [unsaved]);

  const store = useMemo(() => ({ typed, put, drop, latest }), [typed, put, drop, latest]);
  return <DraftsContext value={store}>{children}</DraftsContext>;
}

/** All that was typed and not saved, by the keys of the forms, and how to change them. */
export function useAllDrafts(): Store {
  const store = useContext(DraftsContext);
  if (!store) throw new Error("useAllDrafts needs Drafts around it");
  return store;
}

/**
 * Like useState for what is typed into a form, but it is still there when the person comes
 * back to the page. `empty` is the form as it is before they type.
 *
 * The third one forgets the draft: call it once it is saved. It works after the page is
 * gone too. Disable the form meanwhile, with `busy` of useSaving (lib/saving).
 *
 * The fourth one gives the draft as it is now. If another page can write the same draft, ask it
 * again after every `await`, before you replace or forget what is there.
 *
 * While a draft differs from `empty`, closing or reloading the tab asks first.
 */
export function useDraft<T>(key: string, empty: T): [T, (next: T) => void, () => void, () => T] {
  const store = useContext(DraftsContext);
  if (!store) throw new Error("useDraft needs Drafts around it");
  const { typed, put, drop, latest } = store;
  const set = (next: T) => {
    if (JSON.stringify(next) === JSON.stringify(empty)) drop(key);
    else put(key, next);
  };
  const orEmpty = (draft: unknown) => (draft === undefined ? empty : (draft as T));
  return [orEmpty(typed.get(key)), set, () => drop(key), () => orEmpty(latest(key))];
}
