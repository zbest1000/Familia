"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useSearchParams } from "next/navigation";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import { afterAccount } from "@/lib/after-sign-up";
import { api, whoIsSignedIn } from "@/lib/api";
import { MAIN_LINK } from "@/lib/buttons";
import { FocusedTitle } from "@/lib/focused-title";
import { forgetLinkTokens } from "@/lib/link-token";
import { LoadFailed } from "@/lib/load-failed";
import { Progress } from "@/lib/progress";
import { useRefocus } from "@/lib/refocus";
import { safeNext, withNext } from "@/lib/safe-next";
import { signOutHere } from "@/lib/session";
import { SignOutButton } from "@/lib/sign-out-button";
import { whyFailed } from "@/lib/why-failed";

import type { AllDetails, Details } from "@/lib/details-form";

// Signing up is three pages. The server keeps only which email was confirmed in this
// browser, for 30 minutes. What the person types about themselves is only in the memory
// that these pages share: never in the address, the history or browser storage, and gone
// when the page is loaded again. It reaches the server when they have agreed to the texts.

/** Why a sign-up can't go on. */
export type Ended =
  | { why: "over" | "exists" | "adults_only" | "too_young" | "country_closed" }
  /** There is no sign-up any more, but they are signed in: perhaps it has just worked. */
  | { why: "signedIn"; email: string | null }
  /** All tabs share one sign-up, and another one confirmed another address. */
  | { why: "replaced"; email: string };

type Typed = {
  /** The address that they were typed for. */
  email: string;
  details: Details;
  /** What Continue accepted. Any edit takes it back, so nobody agrees with older details. */
  done: AllDetails | null;
};

/**
 * The email, the details and the agreements. With family features, the page after them
 * (setup/family) is the fourth.
 */
const STEPS = 3;

type Shared = {
  /** Whether this site has family features. */
  familyEnabled: boolean;
  typed: Typed | null;
  setTyped: Dispatch<SetStateAction<Typed | null>>;
  ended: Ended | null;
  /** Nothing of what was typed stays. */
  end: (ended: Ended) => void;
  /** The page with the agreements was loaded again, so the details are asked again. */
  askedAgain: boolean;
  setAskedAgain: (askedAgain: boolean) => void;
  /**
   * One at a time: whoever starts over while the account is being made would leave it, and
   * be signed in to it, on a computer that may not be theirs.
   */
  busy: boolean;
  setBusy: (busy: boolean) => void;
  /** Nothing is left of an earlier sign-up. */
  startAfresh: () => void;
};

const SignUpContext = createContext<Shared | null>(null);

export function useSignUp(): Shared {
  const shared = useContext(SignUpContext);
  if (!shared) throw new Error("useSignUp needs SignUp around it");
  return shared;
}

export function SignUp({
  familyEnabled,
  children,
}: {
  familyEnabled: boolean;
  children: ReactNode;
}) {
  const [typed, setTyped] = useState<Typed | null>(null);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [askedAgain, setAskedAgain] = useState(false);
  const [busy, setBusy] = useState(false);

  const end = useCallback((why: Ended) => {
    setTyped(null);
    setEnded(why);
  }, []);
  const startAfresh = useCallback(() => {
    setTyped(null);
    setEnded(null);
    setAskedAgain(false);
  }, []);

  return (
    <SignUpContext
      value={{
        familyEnabled,
        typed,
        setTyped,
        ended,
        end,
        askedAgain,
        setAskedAgain,
        busy,
        setBusy,
        startAfresh,
      }}
    >
      {children}
    </SignUpContext>
  );
}

export const useNext = () => safeNext(useSearchParams().get("next"));

export function SignUpProgress({ step }: { step: number }) {
  const { familyEnabled } = useSignUp();
  return <Progress stage="progress.account" step={step} of={familyEnabled ? STEPS + 1 : STEPS} />;
}

/** What became of a sign-up that is not there any more. Throws if nobody can tell. */
async function whatBecameOfIt(): Promise<Ended> {
  const answer = await whoIsSignedIn();
  if (answer.is === "unknown") throw new Error("no answer who is signed in");
  return answer.is === "person" ? { why: "signedIn", email: answer.user.email } : { why: "over" };
}

/** A page after the code. `children` gets the address that was confirmed. */
export function AfterCode({
  title,
  step,
  children,
}: {
  title: string;
  step: number;
  children: (email: string) => ReactNode;
}) {
  const { ended, end } = useSignUp();
  const [email, setEmail] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const pending = await api.pendingSignup();
      if (pending) setEmail(pending.email);
      else end(await whatBecameOfIt());
    } catch {
      setFailed(true);
    }
  }, [end]);
  useEffect(() => {
    if (!ended) void load();
  }, [ended, load]);

  if (ended) return <CannotGoOn ended={ended} />;
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <SignUpProgress step={step} />
      {email ? <FocusedTitle>{title}</FocusedTitle> : <Heading level={1}>{title}</Heading>}
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "signup.loadFailed")}
          onRetry={() => void load()}
        />
      ) : email ? (
        <>
          <WhoseSignUp email={email} />
          {children(email)}
        </>
      ) : (
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      )}
    </main>
  );
}

/** Someone may have left their sign-up open for the next person at this browser. */
function WhoseSignUp({ email }: { email: string }) {
  const next = useNext();
  const { busy, setBusy } = useSignUp();
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  async function onStartOver() {
    setBusy(true);
    setError(null);
    try {
      await api.forgetSignup();
      // The link was for whoever opened it.
      forgetLinkTokens();
      // A new page, so that nothing of this one is left in memory.
      window.location.replace(withNext("/signup", next));
    } catch (err) {
      setError(whyFailed(err, t("en", "signup.startOverFailed")));
      setBusy(false);
      refocus();
    }
  }

  return (
    <div ref={area} className="mt-2 text-sm">
      <Text emphasis="secondary" className="break-words">
        {t("en", "signup.as", { email })}
      </Text>
      <button
        type="button"
        data-focus
        disabled={busy}
        onClick={() => void onStartOver()}
        className="py-1 underline disabled:opacity-50"
      >
        {t("en", "signup.notYou")}
      </button>
      {error ? (
        <Text role="alert" emphasis="error">
          {error}
        </Text>
      ) : null}
    </div>
  );
}

/** False if it failed. */
async function signOutAndLeave(): Promise<boolean> {
  const isOut = await signOutHere();
  // A new page, so that nothing of this one is left in memory.
  if (isOut) window.location.replace("/signin");
  return isOut;
}

/** Links here load a new page, so that nothing of this one is left in memory. */
function CannotGoOn({ ended }: { ended: Ended }) {
  const next = useNext();
  const { familyEnabled } = useSignUp();
  const startOver = (
    <a href={withNext("/signup", next)} className="py-1 underline">
      {t("en", "signup.startOver")}
    </a>
  );
  const signIn = (
    <a href={withNext("/signin", next)} className="py-1 underline">
      {t("en", "signin.title")}
    </a>
  );
  const page = (title: string, texts: string[], links: ReactNode) => (
    <main className="mx-auto max-w-md px-4 py-16">
      <FocusedTitle>{title}</FocusedTitle>
      <Card className="mt-6 flex flex-col items-start gap-3">
        {texts.map((text) => (
          <Text key={text} className="max-w-full break-words">
            {text}
          </Text>
        ))}
        <div className="flex flex-wrap gap-x-6">{links}</div>
      </Card>
    </main>
  );

  if (ended.why === "over") {
    return page(
      t("en", "signup.over.title"),
      [t("en", "signup.over")],
      <>
        {signIn}
        {startOver}
      </>,
    );
  }
  if (ended.why === "signedIn") {
    return page(
      t("en", "signup.signedIn.title"),
      ended.email ? [t("en", "signup.signedIn", { email: ended.email })] : [],
      <div className="flex flex-wrap items-start gap-3">
        <a href={afterAccount(next, familyEnabled)} className={MAIN_LINK}>
          {t("en", "signup.signedIn.goOn")}
        </a>
        <SignOutButton signOut={signOutAndLeave} />
      </div>,
    );
  }
  if (ended.why === "exists") {
    return page(t("en", "signup.exists.title"), [t("en", "signup.exists")], signIn);
  }
  if (ended.why === "replaced") {
    return page(
      t("en", "signup.replaced.title"),
      [t("en", "signup.replaced", { email: ended.email })],
      <a href={withNext("/signup/details", next)} className="py-1 underline">
        {t("en", "signup.replaced.goOn")}
      </a>,
    );
  }
  const [title, text] =
    ended.why === "adults_only"
      ? (["signup.adultsOnly.title", "signup.adultsOnly"] as const)
      : ended.why === "too_young"
        ? (["signup.tooYoung.title", "signup.tooYoung"] as const)
        : (["signup.countryClosed.title", "signup.countryClosed"] as const);
  return page(
    t("en", title),
    [t("en", text), t("en", "signup.notSaved"), t("en", "signup.orStartOver")],
    startOver,
  );
}
