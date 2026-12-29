"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { usePathname } from "next/navigation";
import {
  Component,
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import { AccountClosed } from "@/lib/account-closed";
import { api, isPageOf, onRefused, pagePerson, whoIsSignedIn } from "@/lib/api";
import { MAIN_LINK } from "@/lib/buttons";
import { RETURN_PAGE } from "@/lib/connect/pages";
import { deviceCopyIsFor } from "@/lib/emergency/device";
import { forgetLinkTokens, isAboutALink, linkTokensAreFor } from "@/lib/link-token";
import { LoadFailed } from "@/lib/load-failed";
import { NewPageLink } from "@/lib/new-page-link";
import { onOtherTab, tellOtherTabs } from "@/lib/other-tabs";
import { safeNext, withNext } from "@/lib/safe-next";
import { TestersBanner } from "@/lib/testers";

import type { Me } from "@familia/sdk";

type Session = {
  user: Me;
  /** Whether this site has family features. */
  familyEnabled: boolean;
  /** Signs out and leaves. False if it failed, and the person is still signed in. */
  signOut: () => Promise<boolean>;
  /**
   * Resolves when the page may be seen: at once, unless it is hidden. Never if it closes.
   * For what a page does outside of itself, such as saving a file.
   */
  shown: () => Promise<void>;
  /**
   * After the person changed their account: gets it anew. The page closes if it can't be
   * used any more, and hides itself if there is no answer.
   */
  refresh: () => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

/** Only inside RequireSession, so in every page under (app) and (setup). */
export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs RequireSession around it");
  return session;
}

/** Everything but a person shows nothing about anyone. */
type View =
  | { is: "loading" | "failed" }
  /** `was`: this page was open for someone who is signed out now. */
  | { is: "signedOut"; was: boolean }
  /** To a new page, so that nothing of this one is left in memory. */
  | { is: "leaving"; to: string }
  /** The page was opened for one person, and another one is signed in. */
  | { is: "other" }
  /** `hidden`: it may be someone else's turn, so the page waits behind this for an answer. */
  | { is: "person"; user: Me; hidden: "loading" | "failed" | null }
  /** Their account can't be used, or not until they agree again. */
  | { is: "closed"; user: Me };

/**
 * Who a page is for. A page belongs to the person who was signed in when it was opened,
 * and to nobody else for as long as anything of it is there (`isPageOf`).
 *
 * It hides itself at once, and asks who is signed in, when that may have changed:
 *
 * - The API refuses a request because nobody is signed in.
 * - The API refuses a request because the account is not ready, or not any more.
 * - Another tab says that someone signed in, up or out.
 *
 * For the same person it is then there again as it was, with what they typed. For anyone
 * else, or when nobody is signed in, nothing of it is left: what was typed must neither
 * be saved for the next person nor be shown to them. The pages that they get say so.
 *
 * It empties itself without asking when
 *
 * - the API refuses a request because someone else is signed in, and
 * - it is left. Browsers keep pages for the Back button as they were, with all their
 *   data, so coming back starts from nothing.
 *
 * It also asks when it is looked at again, and when the person goes on to another page of
 * the site, without hiding.
 *
 * `onSignedOut` decides what happens when nobody is signed in, and `viewFor` what a person
 * gets, which depends on the state of their account.
 */
function usePagePerson(
  onSignedOut: (was: { signedIn: boolean }) => View,
  viewFor: (user: Me) => View,
) {
  const [view, setView] = useState<View>({ is: "loading" });
  const now = useRef<View>(view);

  // The questions who is signed in, by number. Answers can overtake each other: one that
  // is older than what is known already changes nothing.
  const asked = useRef(0);
  const known = useRef(0);

  // Several requests can be refused together, but only the first may leave.
  const leaving = useRef(false);
  const waiting = useRef<(() => void)[]>([]);

  /** At once: until the page is drawn again, someone could read or send what is there. */
  const become = useCallback((next: View) => {
    if (leaving.current) return;
    now.current = next;
    flushSync(() => setView(next));
    if (next.is === "person" && !next.hidden) {
      for (const go of waiting.current.splice(0)) go();
    }
    if (next.is !== "leaving") return;
    leaving.current = true;
    window.location.replace(next.to);
  }, []);

  /** The answers to what was asked until now do not count any more. */
  const forgetQuestions = useCallback(() => {
    known.current = asked.current;
  }, []);

  /** For what the page learned in another way than by asking. */
  const becomeNow = useCallback(
    (next: View) => {
      forgetQuestions();
      become(next);
    },
    [become, forgetQuestions],
  );

  /** False if there was no answer. */
  const check = useCallback(async () => {
    if (leaving.current) return true;
    const mine = ++asked.current;
    const answer = await whoIsSignedIn();
    if (leaving.current || mine <= known.current) return true;
    const page = now.current;
    if (answer.is === "unknown") {
      // A page that is not hidden goes on as it is, and a newer question may tell yet.
      if (mine !== asked.current) return true;
      if (page.is === "loading") become({ is: "failed" });
      if (page.is === "person" && page.hidden) become({ ...page, hidden: "failed" });
      return false;
    }
    known.current = mine;
    if (answer.is === "nobody") {
      become(onSignedOut({ signedIn: answer.sessionEnded || pagePerson() !== null }));
    } else if (answer.is === "other" || !isPageOf(answer.user.id)) {
      forgetLinkTokens();
      become({ is: "other" });
    } else {
      linkTokensAreFor(answer.user.id);
      // Here, so that it also goes for someone whose account is not finished, or is closed.
      deviceCopyIsFor(answer.user.id);
      const next = viewFor(answer.user);
      if (page.is !== "person" || next.is !== "person") become(next);
      else if (page.hidden || !isSame(page.user, next.user)) become(next);
    }
    return true;
  }, [become, onSignedOut, viewFor]);

  const hideAndCheck = useCallback(() => {
    const page = now.current;
    becomeNow(page.is === "person" ? { ...page, hidden: "loading" } : { is: "loading" });
    void check();
  }, [becomeNow, check]);

  useEffect(() => {
    // Several requests can be refused together. One question is enough.
    const askOnce = () => {
      if (now.current.is !== "person" || now.current.hidden !== "loading") hideAndCheck();
    };
    const stops = [
      onRefused({
        onSignedOut: askOnce,
        onNotReady: askOnce,
        onOtherPerson: () => {
          forgetLinkTokens();
          becomeNow({ is: "other" });
        },
      }),
      onOtherTab(() => hideAndCheck()),
    ];
    const onHide = (e: PageTransitionEvent) => {
      if (e.persisted) becomeNow({ is: "loading" });
    };
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      leaving.current = false;
      hideAndCheck();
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
      forgetQuestions();
    };
  }, [becomeNow, check, forgetQuestions, hideAndCheck]);

  const shown = useCallback(
    () =>
      new Promise<void>((resolve) => {
        if (now.current.is === "person" && !now.current.hidden) resolve();
        else waiting.current.push(resolve);
      }),
    [],
  );

  const refresh = useCallback(async () => {
    if (!(await check())) hideAndCheck();
  }, [check, hideAndCheck]);

  return { view, become: becomeNow, check, hideAndCheck, shown, refresh };
}

const isSame = (one: Me, other: Me) => JSON.stringify(one) === JSON.stringify(other);

function toSignIn({ signedIn }: { signedIn: boolean }): View {
  const { pathname, search } = window.location;
  // A code from another health system belongs in no other address, and works only once.
  const query = new URLSearchParams({ next: pathname + (pathname === RETURN_PAGE ? "" : search) });
  if (signedIn) query.set("reason", "signed-out");
  return { is: "leaving", to: `/signin?${query}` };
}

const SETUP = "/setup/account";
/** Where someone from 13 to 17 waits until a guardian has confirmed them. */
const GUARDIAN = "/setup/guardian";
/** How someone signs in is theirs to look after, whatever state their account is in. */
const ABOUT_SIGNING_IN = ["/me/security", "/me/sessions"];
/** A teen can't end the wait alone, and must be able to withdraw and leave families meanwhile. */
const OPEN_WHILE_WAITING = [...ABOUT_SIGNING_IN, "/me/privacy"];

const person = (user: Me) => ({ is: "person", user, hidden: null }) as const;
const isHidden = (view: View) => view.is === "person" && view.hidden !== null;

const waits = (user: Me) => user.accountState === "needs_guardian";

/** What a closed account gets on a page, or a teen who waits: they are on their way elsewhere. */
function closedOn(pathname: string, user: Me): View {
  const open = waits(user) ? OPEN_WHILE_WAITING : ABOUT_SIGNING_IN;
  if (open.includes(pathname)) return person(user);
  return waits(user) ? { is: "loading" } : { is: "closed", user };
}

/** The page that finishes the account, or null if it is finished or closed. */
function pageToFinish({ accountState }: Me): string | null {
  if (accountState === "needs_guardian") return GUARDIAN;
  return accountState === "needs_details" || accountState === "needs_consent" ? SETUP : null;
}

function onlyReady(user: Me): View {
  const { pathname, search } = window.location;
  if (user.accountState === "ready") return person(user);
  if (waits(user) && OPEN_WHILE_WAITING.includes(pathname)) return person(user);
  const finish = pageToFinish(user);
  if (finish) return { is: "leaving", to: withNext(finish, pathname + search) };
  return closedOn(pathname, user);
}

/** The other way round: someone whose account is ready goes where they wanted to go. */
function onlyUnfinished(user: Me): View {
  const next = safeNext(new URLSearchParams(window.location.search).get("next"));
  if (user.accountState === "ready") {
    return {
      is: "leaving",
      to: [SETUP, GUARDIAN].some((page) => next.startsWith(page)) ? "/home" : next,
    };
  }
  const finish = pageToFinish(user);
  if (!finish) return { is: "closed", user };
  return finish === window.location.pathname
    ? person(user)
    : { is: "leaving", to: withNext(finish, next) };
}

/**
 * Shows a page only to someone who is signed in and whose account is ready. Pages need no
 * check of their own. What happens to anyone else, now or as soon as a later request finds
 * it out:
 *
 * - Nobody is signed in: to the sign-in page once, and back here afterwards.
 * - Something is missing for the account: to /setup/account, and back here afterwards. For
 *   a teen without a guardian, to /setup/guardian, but for the pages about signing in and
 *   about what they agreed to.
 * - The account is closed, or the agreement withdrawn: a page that says so, in place of
 *   this one.
 *
 * It stays while the person goes from page to page, and looks again each time.
 *
 * `setup`: for the pages where an account is finished.
 */
export function RequireSession({
  familyEnabled,
  setup = false,
  children,
}: {
  familyEnabled: boolean;
  setup?: boolean;
  children: ReactNode;
}) {
  const {
    view: known,
    become,
    check,
    hideAndCheck,
    shown,
    refresh,
  } = usePagePerson(toSignIn, setup ? onlyUnfinished : onlyReady);
  const signOut = useSignOut(become);

  const pathname = usePathname();
  const lookedAt = useRef(pathname);
  useEffect(() => {
    if (lookedAt.current === pathname) return;
    lookedAt.current = pathname;
    void check();
  }, [pathname, check]);

  // For a closed account, some pages open and others don't. That can't wait for the answer.
  const isClosed = "user" in known && known.user.accountState !== "ready" && !setup;
  const view = isClosed && !isHidden(known) ? closedOn(pathname, known.user) : known;

  if (view.is === "person") {
    const { user, hidden } = view;
    return (
      <Hideable hidden={hidden} onRetry={hideAndCheck}>
        <SessionContext value={{ user, familyEnabled, signOut, shown, refresh }}>
          {children}
        </SessionContext>
      </Hideable>
    );
  }
  if (view.is === "closed") return <AccountClosed user={view.user} signOut={signOut} />;
  return <NoPerson view={view} onRetry={hideAndCheck} />;
}

/** Signs out, here and in the other tabs. False if it failed. The page must be left then. */
export async function signOutHere(): Promise<boolean> {
  try {
    await api.webSignout();
  } catch {
    return false;
  }
  forgetLinkTokens();
  tellOtherTabs("signedOut");
  return true;
}

/** Signs out and leaves. False if it failed. */
const useSignOut = (become: (next: View) => void) =>
  useCallback(async () => {
    if (!(await signOutHere())) return false;
    become({ is: "leaving", to: "/signin" });
    return true;
  }, [become]);

/**
 * For a page that is also there for someone who is not signed in. `children` gets
 * whether someone is, and starts afresh when that changes.
 */
export function WithOrWithoutSession({ children }: { children: (signedIn: boolean) => ReactNode }) {
  const { view, become, hideAndCheck } = usePagePerson(stay, onlyReady);
  const signOut = useSignOut(become);
  if (view.is === "person") {
    return (
      <Hideable hidden={view.hidden} onRetry={hideAndCheck}>
        {children(true)}
      </Hideable>
    );
  }
  if (view.is === "closed") return <AccountClosed user={view.user} signOut={signOut} />;
  if (view.is === "signedOut") {
    return (
      <>
        {view.was ? <Notice>{t("en", "auth.signedOut")}</Notice> : null}
        <Fragment key="out">{children(false)}</Fragment>
      </>
    );
  }
  return <NoPerson view={view} onRetry={hideAndCheck} />;
}

const stay = ({ signedIn }: { signedIn: boolean }): View => ({ is: "signedOut", was: signedIn });

/** Why what was typed is gone, above the page that starts afresh. */
function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 pt-6">
      <Card role="alert">
        <Text>{children}</Text>
      </Card>
    </div>
  );
}

/**
 * A page that can be hidden without losing anything. While it is, nothing of it can be
 * seen, focused, read by a screen reader or sent. Then it is there again as it was, with
 * the focus and the scrolling.
 */
function Hideable({
  hidden,
  onRetry,
  children,
}: {
  hidden: "loading" | "failed" | null;
  onRetry: () => void;
  children: ReactNode;
}) {
  const isHidden = hidden !== null;
  return (
    <>
      <KeepsPlace hidden={isHidden}>{children}</KeepsPlace>
      {isHidden ? (
        <Cover>
          <NoPerson view={{ is: hidden }} onRetry={onRetry} />
        </Cover>
      ) : null}
    </>
  );
}

type Place = { focused: Element | null; scrolled: number };

/** A class, because only one can look at the page right before React changes it. */
class KeepsPlace extends Component<{ hidden: boolean; children: ReactNode }> {
  private place: Place | null = null;

  override getSnapshotBeforeUpdate(before: { hidden: boolean }): null {
    if (this.props.hidden && !before.hidden) {
      this.place = { focused: document.activeElement, scrolled: window.scrollY };
    }
    return null;
  }

  override componentDidUpdate(before: { hidden: boolean }): void {
    if (this.props.hidden || !before.hidden || !this.place) return;
    const { focused, scrolled } = this.place;
    this.place = null;
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
    window.scrollTo(0, scrolled);
  }

  override render(): ReactNode {
    const { hidden, children } = this.props;
    // `contents`: the element itself changes nothing about how the page looks.
    return (
      <div hidden={hidden} inert={hidden} className={hidden ? undefined : "contents"}>
        {children}
      </div>
    );
  }
}

/**
 * A dialog, because the page may have one open, which would keep the focus to itself. It
 * covers the banner for testers too, so it has its own.
 */
function Cover({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = () => dialog.current?.showModal();
  useLayoutEffect(() => {
    open();
    // A second Escape would close it whatever onCancel says, and a third one the dialog
    // of the page.
    const stay = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.preventDefault();
    };
    window.addEventListener("keydown", stay, true);
    return () => window.removeEventListener("keydown", stay, true);
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={t("en", "state.loading")}
      onCancel={(e) => e.preventDefault()}
      onClose={open} // By another way than Escape, such as a phone's Back button.
      className="m-0 h-full max-h-none w-full max-w-none bg-white p-0 text-inherit outline-none backdrop:bg-transparent"
    >
      <TestersBanner />
      {children}
    </dialog>
  );
}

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
        <NewPageLink href="/home" className={MAIN_LINK}>
          {t("en", "page.goHome")}
        </NewPageLink>
        <NewPageLink href="/signin" className="text-sm underline">
          {t("en", "session.otherSignIn")}
        </NewPageLink>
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
  /** Whether the other tab cost them something. */
  const [lost, setLost] = useState(false);
  const typed = useRef(false);
  useEffect(() => {
    const empty = (byOtherTab: boolean) => {
      const something = typed.current;
      typed.current = false;
      flushSync(() => {
        setTurn((n) => n + 1);
        if (something) setLost(byOtherTab);
      });
    };
    const onHide = (e: PageTransitionEvent) => {
      if (e.persisted) empty(false);
    };
    const stop = onOtherTab(() => empty(true));
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      stop();
    };
  }, []);
  return (
    <div className="contents" onInput={() => (typed.current = true)}>
      {lost ? <Notice>{t("en", "session.formEmptied")}</Notice> : null}
      <Fragment key={turn}>{children}</Fragment>
    </div>
  );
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
          if (key.startsWith("familia.") && !isAboutALink(key)) storage.removeItem(key);
        }
      } catch {
        // Storage is blocked, so nothing was kept there.
      }
    }
  }, []);
  return null;
}

/** On every page, whether it needs a session or not: an invitation stays for nobody else. */
export function ForgetsInvitation() {
  useEffect(
    () =>
      onOtherTab((news) => {
        if (news === "signedOut") forgetLinkTokens();
      }),
    [],
  );
  return null;
}
