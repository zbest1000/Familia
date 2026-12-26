"use client";

import { t } from "@familia/copy";
import { SecondStepCode, SignInCode } from "@familia/domain";
import { isEmailUnavailable, secondStepProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { useRefocus } from "@/lib/refocus";
import { safeNext } from "@/lib/safe-next";
import { EmptiedForm, goOnSignedIn } from "@/lib/session";

type Mode = "email" | "code" | "secondStep";

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <EmptiedForm>
        <SignInForm />
      </EmptiedForm>
    </Suspense>
  );
}

function SignInForm() {
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const [mode, setMode] = useState<Mode>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  async function onSubmitEmail(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.startSignin(email);
      setChallengeId(res.challengeId);
      setMode("code");
    } catch (err) {
      setError(
        (await isEmailUnavailable(err))
          ? t("en", "auth.codeNotSent")
          : "We couldn't start sign-in. Try again.",
      );
    } finally {
      setBusy(false);
      refocus();
    }
  }

  async function onSubmitCode(e: FormEvent) {
    e.preventDefault();
    if (!challengeId) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.webVerifySignin({ challengeId, code });
      if ("secondStep" in res) {
        setChallengeId(res.challengeId);
        setCode("");
        setMode("secondStep");
        return;
      }
      goOnSignedIn(next);
    } catch {
      setError("That code didn't work. Try again, or request a new one.");
    } finally {
      setBusy(false);
      refocus();
    }
  }

  async function onSubmitSecondStep(e: FormEvent) {
    e.preventDefault();
    if (!challengeId) return;
    setError(null);
    setBusy(true);
    try {
      await api.webFinishSignin({ challengeId, code });
      goOnSignedIn(next);
    } catch (err) {
      const problem = await secondStepProblem(err, code);
      if (problem === "sign_in_again") startAgain();
      else setCode("");
      setError(t("en", `secondStep.problem.${problem}`));
    } finally {
      setBusy(false);
      refocus();
    }
  }

  function startAgain() {
    setMode("email");
    setCode("");
    setChallengeId(null);
    setError(null);
    refocus();
  }

  const secondStep = mode === "secondStep";
  const codeComplete = (secondStep ? SecondStepCode : SignInCode).safeParse(code).success;

  return (
    <main ref={area} className="mx-auto max-w-md px-4 py-16">
      <Heading level={1}>Welcome back</Heading>
      <Text emphasis="secondary" className="mt-2">
        {secondStep
          ? t("en", "auth.secondStep.hint")
          : "Enter the email you used to sign up. We'll send a one-time code."}
      </Text>

      {searchParams.get("reason") === "signed-out" ? (
        <Card role="status" className="mt-6">
          <Text>{t("en", "auth.signedOut")}</Text>
        </Card>
      ) : null}

      <Card className="mt-8">
        {mode === "email" ? (
          <form onSubmit={onSubmitEmail} className="flex flex-col gap-3">
            <label htmlFor="email" className="text-sm font-medium">
              Email
            </label>
            <input
              id="email"
              data-focus
              name="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="submit"
              disabled={busy}
              className="mt-2 rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {busy ? "Sending…" : "Send code"}
            </button>
          </form>
        ) : (
          <form
            key={mode}
            onSubmit={secondStep ? onSubmitSecondStep : onSubmitCode}
            className="flex flex-col gap-3"
          >
            <label htmlFor="code" className="text-sm font-medium">
              {secondStep
                ? t("en", "auth.secondStep.label")
                : t("en", "auth.codeSentTo", { email })}
            </label>
            <input
              id="code"
              data-focus
              name="code"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-center text-lg tracking-wide dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="submit"
              disabled={busy || !codeComplete}
              className="mt-2 rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              {busy ? "Verifying…" : "Verify and sign in"}
            </button>
            <button
              type="button"
              onClick={startAgain}
              className="mt-1 text-xs text-zinc-500 underline"
            >
              {t("en", "auth.useAnotherEmail")}
            </button>
          </form>
        )}

        {error ? (
          <Text role="alert" emphasis="error" className="mt-3 text-sm">
            {error}
          </Text>
        ) : null}
      </Card>

      <Text emphasis="tertiary" className="mt-6 text-center text-xs">
        New here?{" "}
        <a className="underline" href={`/signup?next=${encodeURIComponent(next)}`}>
          Create an account
        </a>
        .
      </Text>
    </main>
  );
}
