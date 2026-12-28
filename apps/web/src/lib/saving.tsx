"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { SECOND_BUTTON } from "@/lib/buttons";
import { download } from "@/lib/download";
import { Notice } from "@/lib/notice";

import type { Route } from "next";

/**
 * What became of a form after its page was left. Whoever looks at the screen can read it on
 * any page, so it says nothing that was typed and nothing about their health.
 */
export type News = {
  text: string;
  failed?: boolean;
  /** Where the form is. */
  page?: { href: Route; name: string };
  file?: { blob: Blob; name: string };
};

type Store = {
  busy: ReadonlySet<string>;
  news: ReadonlyMap<string, News>;
  /** False if it runs already. */
  begin: (key: string) => boolean;
  end: (key: string, saved: boolean) => void;
  tell: (key: string, news: News | null) => void;
  idOf: (key: string, answers: unknown, untilSaved: boolean) => string;
  idOfSame: (key: string, answers: unknown, lifetime: number) => string;
  tried: (key: string) => unknown[];
  endDraft: (key: string) => void;
};

/** What was tried to be saved under one ID, and since when. */
type Tried = { id: string; since: number; answers: string[] };

/** For `draftIdOfSame`. */
export const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** What can't be corrected, by what was in it. `last` is the one that was tried last. */
type Sent = { ids: Map<string, { id: string; since: number }>; last: string };

/** Less than nothing if the clock was set back. Then nobody knows how long it was. */
const isWithin = (time: number, since: number, now: number) => now >= since && now - since <= time;

/**
 * Whether these answers belong to what was tried before. If they are the same, always: they may
 * be saved already. Other ones replace the saved ones, so only while they are surely a
 * correction. Someone who writes days later means another check-in, and the first must stay.
 */
function isSameDraft({ since, answers }: Tried, now: number, next: string): boolean {
  if (answers.includes(next)) return true;
  const isToday = new Date(since).toDateString() === new Date(now).toDateString();
  return isToday && isWithin(HOUR, since, now);
}

const SavingContext = createContext<Store | null>(null);

function useStore(): Store {
  const store = useContext(SavingContext);
  if (!store) throw new Error("useSaving needs Saving around it");
  return store;
}

/** Without `key`, if there is one. The same map if not, so that nothing is drawn again. */
function without<T>(all: ReadonlyMap<string, T>, key: string): ReadonlyMap<string, T> {
  if (!all.has(key)) return all;
  const rest = new Map(all);
  rest.delete(key);
  return rest;
}

/**
 * Knows which forms are being saved, on whatever page the person is. Like Drafts it has to be
 * inside RequireSession, and forgets everything when the person's turn at this tab ends.
 */
export function Saving({ children }: { children: ReactNode }) {
  // At once, where a state would let two presses through before the page is drawn again.
  const running = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [news, setNews] = useState<ReadonlyMap<string, News>>(new Map());
  const drafts = useRef(new Map<string, Tried>());
  const sent = useRef(new Map<string, Sent>());

  const tell = useCallback(
    (key: string, one: News | null) =>
      setNews((all) => (one ? new Map(all).set(key, one) : without(all, key))),
    [],
  );
  const begin = useCallback(
    (key: string) => {
      if (running.current.has(key)) return false;
      running.current.add(key);
      setBusy(new Set(running.current));
      tell(key, null);
      return true;
    },
    [tell],
  );
  const endDraft = useCallback((key: string) => {
    drafts.current.delete(key);
    // Only this one. Others may have been sent too, without an answer.
    const all = sent.current.get(key);
    all?.ids.delete(all.last);
  }, []);
  const end = useCallback(
    (key: string, saved: boolean) => {
      running.current.delete(key);
      setBusy(new Set(running.current));
      if (saved) endDraft(key);
    },
    [endDraft],
  );
  const tried = useCallback(
    (key: string) =>
      (drafts.current.get(key)?.answers ?? []).map((one) => JSON.parse(one) as unknown),
    [],
  );
  const idOf = useCallback((key: string, answers: unknown, untilSaved: boolean) => {
    const now = Date.now();
    const next = JSON.stringify(answers);
    const before = drafts.current.get(key);
    const draft =
      before && (untilSaved || isSameDraft(before, now, next))
        ? { ...before, answers: [...before.answers, next] }
        : { id: crypto.randomUUID(), since: now, answers: [next] };
    drafts.current.set(key, draft);
    return draft.id;
  }, []);
  const idOfSame = useCallback((key: string, answers: unknown, lifetime: number) => {
    const now = Date.now();
    const what = JSON.stringify(answers);
    const ids = sent.current.get(key)?.ids ?? new Map();
    const before = ids.get(what);
    const one =
      before && isWithin(lifetime, before.since, now)
        ? before
        : { id: crypto.randomUUID(), since: now };
    sent.current.set(key, { ids: ids.set(what, one), last: what });
    return one.id;
  }, []);

  const store = useMemo(
    () => ({ busy, news, begin, end, tell, idOf, idOfSame, tried, endDraft }),
    [busy, news, begin, end, tell, idOf, idOfSame, tried, endDraft],
  );
  return <SavingContext value={store}>{children}</SavingContext>;
}

/**
 * For a form that can be left while it is being saved. `key` is the one of its draft.
 *
 * - `busy`: it is being saved, also if that began before the person left and came back. The
 *   form is disabled then, or they could save the same thing again.
 * - `begin` and `end` go around the saving. Stop if `begin` gives false: it runs already.
 * - `draftId` gives the ID to send with these answers, by which the API knows a repeat when the
 *   first answer was lost. For a check-in, the API puts other answers with the same ID in place
 *   of the saved ones, so they only get it as a correction: within an hour of the first try, on
 *   the same day. If the saved one was corrected on its own page, the API changes nothing and the
 *   form asks. For a record it changes nothing and asks, so `untilSaved` keeps the ID.
 * - `draftIdOfSame` is for what can't be corrected, such as something that was sent. The API then
 *   ignores other answers with the same ID, so only the very same ones get it again, and only
 *   for `lifetime`: whoever sends the same words later means something new.
 * - `tried` gives the answers that were sent under this ID, the first ones first. How many
 *   there are tells the API which of two check-ins with one ID is the newer one.
 * - `endDraft`: what was tried last is over, so the next one is something else.
 * - `isHere`: whether the page that began it is still there. If not, `tell` says what became
 *   of it wherever they are.
 */
export function useSaving(key: string) {
  const { busy, begin, end, tell, idOf, idOfSame, tried, endDraft } = useStore();
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return {
    busy: busy.has(key),
    begin: () => begin(key),
    end: (saved: boolean) => end(key, saved),
    tell: (news: News) => tell(key, news),
    draftId: (answers: unknown, { untilSaved = false } = {}) => idOf(key, answers, untilSaved),
    draftIdOfSame: (answers: unknown, lifetime: number) => idOfSame(key, answers, lifetime),
    tried: () => tried(key),
    endDraft: () => endDraft(key),
    isHere: () => here.current,
  };
}

/** What `tell` said, until it is closed or the form is saved again. */
export function NewsOfForms() {
  const { news, tell } = useStore();
  const pathname = usePathname();
  const place = useRef<HTMLDivElement>(null);

  function onClose(key: string) {
    flushSync(() => tell(key, null));
    // The button is gone, and the keyboard goes on from here.
    place.current?.focus();
  }

  return (
    // Always there, so that a screen reader says what comes into it. It stays in view, or
    // nobody who has scrolled would see it, but leaves room for the page in large text.
    <div
      ref={place}
      tabIndex={-1}
      aria-live="polite"
      data-testid="news"
      className="sticky top-0 z-10 max-h-[40vh] overflow-y-auto outline-none [@media(max-height:26rem)]:static [@media(max-height:26rem)]:max-h-none"
    >
      {[...news].map(([key, { text, failed, page, file }]) => (
        <Notice key={key} onClose={() => onClose(key)}>
          <Text emphasis={failed ? "error" : "primary"}>{text}</Text>
          {file ? (
            <button
              type="button"
              onClick={() => download(file.blob, file.name)}
              className={`bg-white ${SECOND_BUTTON}`}
            >
              {t("en", "left.packet.save")}
            </button>
          ) : null}
          {page && page.href !== pathname ? (
            <Link
              href={page.href}
              onClick={() => tell(key, null)}
              className="inline-flex min-h-11 items-center underline"
            >
              {page.name}
            </Link>
          ) : null}
        </Notice>
      ))}
    </div>
  );
}
