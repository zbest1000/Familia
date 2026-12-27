"use client";

import { t } from "@familia/copy";
import { SignInCode } from "@familia/domain";
import { codeProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { whyNotSent, whyRefused } from "@/lib/emailed-code";
import { Field } from "@/lib/field";
import { useRefocus } from "@/lib/refocus";
import { withNext } from "@/lib/safe-next";

import { SignUpProgress, useNext, useSignUp } from "./sign-up";

/**
 * Which code this page waits for, so that it still can after it was loaded again, as phones
 * do while someone reads their email. A random ID that says nothing about them and is worth
 * nothing without the code. It belongs to this one entry of the tab's history, so a new
 * visit starts from the beginning. The address is not kept.
 */
const waiting = {
  get(): string | null {
    const id = (window.history.state as { signupCode?: unknown } | null)?.signupCode;
    return typeof id === "string" ? id : null;
  },
  set(challengeId: string | null) {
    // With the rest, which is the router's.
    const state = window.history.state as object | null;
    window.history.replaceState({ ...state, signupCode: challengeId }, "");
  },
};

/** The code is asked for with `email`, which is not known after the page was loaded again. */
type Challenge = { id: string; email: string | null };

export default function SignUpPage() {
  return (
    <Suspense fallback={null}>
      <SignUpForm />
    </Suspense>
  );
}

function SignUpForm() {
  const router = useRouter();
  const next = useNext();
  const signIn = `/signin?next=${encodeURIComponent(next)}`;
  const { startAfresh } = useSignUp();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountExists, setAccountExists] = useState(false);
  const [sentAgain, setSentAgain] = useState(false);
  const { area, refocus } = useRefocus<HTMLElement>();

  // What was typed for an earlier code stays until there is a new one: this may be the Back
  // button, and Forward goes on.
  useEffect(() => {
    const id = waiting.get();
    if (id) setChallenge({ id, email: null });
  }, []);

  function clearMessages() {
    setError(null);
    setAccountExists(false);
    setSentAgain(false);
  }

  async function sendCode(again: boolean) {
    clearMessages();
    setBusy(true);
    try {
      const { challengeId } = await api.startSignup(email);
      startAfresh();
      waiting.set(challengeId);
      setChallenge({ id: challengeId, email });
      setCode("");
      setSentAgain(again);
    } catch (err) {
      setError(await whyNotSent(err, { again, otherwise: t("en", "signup.startFailed") }));
    } finally {
      setBusy(false);
      refocus();
    }
  }

  function goOn() {
    startAfresh();
    waiting.set(null);
    router.push(withNext("/signup/details", next));
  }

  async function onVerify(e: FormEvent) {
    e.preventDefault();
    if (!challenge) return;
    clearMessages();
    setBusy(true);
    try {
      await api.confirmSignup({ challengeId: challenge.id, code });
      return goOn();
    } catch (err) {
      const problem = await codeProblem(err);
      if (problem === "unknown" && (await wasConfirmed(challenge))) return goOn();
      if (problem === "account_exists") {
        waiting.set(null);
        setAccountExists(true);
      } else setError(await whyRefused(err));
    }
    setBusy(false);
    refocus();
  }

  function onOtherEmail() {
    clearMessages();
    waiting.set(null);
    setChallenge(null);
    setCode("");
    refocus();
  }

  return (
    <main ref={area} className="mx-auto max-w-md px-4 py-16">
      <SignUpProgress step={1} />
      <Heading level={1}>{t("en", "signup.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "promise.line1")} {t("en", "promise.line2")}
      </Text>

      <Card className="mt-8">
        {challenge ? (
          <form onSubmit={(e) => void onVerify(e)} className="flex flex-col gap-3">
            <label className="break-words text-sm font-medium" htmlFor="code">
              {challenge.email
                ? t("en", "auth.codeSentTo", { email: challenge.email })
                : t("en", "signup.codeFromEmail")}
            </label>
            <input
              id="code"
              data-focus
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-describedby={challenge.email ? undefined : "code-hint"}
              className="w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-center text-lg tracking-widest"
            />
            {challenge.email ? null : (
              <Text id="code-hint" emphasis="secondary" className="text-sm">
                {t("en", "signup.codeWaiting")}
              </Text>
            )}
            <button
              type="submit"
              disabled={busy || !SignInCode.safeParse(code).success}
              className={MAIN_BUTTON}
            >
              {t("en", busy ? "action.checking" : "action.continue")}
            </button>
            <div className="flex flex-wrap justify-between gap-x-4 text-sm">
              <button
                type="button"
                disabled={busy}
                onClick={onOtherEmail}
                className="py-1 underline disabled:opacity-50"
              >
                {t("en", challenge.email ? "auth.useAnotherEmail" : "signup.startOver")}
              </button>
              {challenge.email ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void sendCode(true)}
                  className="py-1 underline disabled:opacity-50"
                >
                  {t("en", "auth.sendNewCode")}
                </button>
              ) : null}
            </div>
            <Text role="status" className="break-words text-sm">
              {sentAgain ? t("en", "auth.newCodeSent", { email }) : null}
            </Text>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendCode(false);
            }}
            className="flex flex-col gap-3"
          >
            <Field
              id="email"
              data-focus
              label="Email"
              type="email"
              required
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={setEmail}
              problem={null}
            />
            <button type="submit" disabled={busy} className={MAIN_BUTTON}>
              {busy ? "Sending…" : "Send code"}
            </button>
          </form>
        )}

        {error || accountExists ? (
          <Text role="alert" emphasis="error" className="mt-3 break-words text-sm">
            {accountExists ? (
              <>
                {challenge?.email
                  ? t("en", "signup.accountExists", { email: challenge.email })
                  : t("en", "signup.exists")}{" "}
                <a href={signIn} className="underline">
                  {t("en", "signup.signInInstead")}
                </a>
              </>
            ) : (
              error
            )}
          </Text>
        ) : null}

        <Text emphasis="tertiary" className="mt-4 text-xs">
          Already have an account?{" "}
          <a href={signIn} className="underline">
            Sign in
          </a>
          .
        </Text>
      </Card>
    </main>
  );
}

/**
 * When there was no answer: whether it worked. Without the address any sign-up in this
 * browser will do, because the next page says whose it is.
 */
async function wasConfirmed({ email }: Challenge): Promise<boolean> {
  const pending = await api.pendingSignup().catch(() => null);
  return pending !== null && (email === null || pending.email === email.trim().toLowerCase());
}
