"use client";

import { t } from "@familia/copy";
import { isBirthDate, SignInCode, TEXT_LIMITS } from "@familia/domain";
import { codeProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { whyNotSent, whyRefused, workedAnyway } from "@/lib/emailed-code";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { useRefocus } from "@/lib/refocus";
import { safeNext } from "@/lib/safe-next";
import { EmptiedForm, goOnSignedIn } from "@/lib/session";

type Mode = "details" | "code";

const MAIN_BUTTON =
  "mt-2 rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white";

export default function SignUpPage() {
  return (
    <Suspense fallback={null}>
      <EmptiedForm>
        <SignUpForm />
      </EmptiedForm>
    </Suspense>
  );
}

/** Today where this person is, as YYYY-MM-DD. */
function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function SignUpForm() {
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const signIn = `/signin?next=${encodeURIComponent(next)}`;
  const [mode, setMode] = useState<Mode>("details");
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accountExists, setAccountExists] = useState(false);
  const [sentAgain, setSentAgain] = useState(false);
  const { area, refocus } = useRefocus<HTMLElement>();

  function clearMessages() {
    setProblem(null);
    setError(null);
    setAccountExists(false);
    setSentAgain(false);
  }

  /** Before a code is sent, because the API would refuse these only together with it. */
  function check(): FieldProblem | null {
    const limit = TEXT_LIMITS.personName;
    const names = findProblem([
      {
        id: "firstName",
        label: t("en", "signup.firstName"),
        value: firstName,
        limit,
        needed: t("en", "signup.noName"),
      },
      { id: "lastName", label: t("en", "signup.lastName"), value: lastName, limit },
    ]);
    if (names || !dateOfBirth || isBirthDate(dateOfBirth, today())) return names;
    return { id: "dob", message: t("en", "signup.birthDateWrong") };
  }

  async function sendCode(again: boolean) {
    clearMessages();
    setBusy(true);
    try {
      const res = await api.startSignup(email);
      setChallengeId(res.challengeId);
      setCode("");
      setMode("code");
      setSentAgain(again);
    } catch (err) {
      setError(await whyNotSent(err, { again, otherwise: t("en", "signup.startFailed") }));
    } finally {
      setBusy(false);
      refocus();
    }
  }

  async function onStart(e: FormEvent) {
    e.preventDefault();
    const found = check();
    if (!found) return sendCode(false);
    clearMessages();
    setProblem(found);
    goToProblem(found);
  }

  async function onVerify(e: FormEvent) {
    e.preventDefault();
    if (!challengeId) return;
    clearMessages();
    setBusy(true);
    try {
      await api.webVerifySignup({
        challengeId,
        code,
        firstName: firstName.trim(),
        lastName: lastName.trim() || undefined,
        dateOfBirth: dateOfBirth || undefined,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      goOnSignedIn(next);
    } catch (err) {
      if (await workedAnyway(err, email)) return goOnSignedIn(next);
      if (codeProblem(err) === "account_exists") setAccountExists(true);
      else setError(whyRefused(err));
    } finally {
      setBusy(false);
      refocus();
    }
  }

  /** Everything that was typed stays. */
  function onChangeDetails() {
    clearMessages();
    setMode("details");
    setCode("");
    setChallengeId(null);
    refocus();
  }

  const optional = (label: string) => (
    <>
      {label} <span className="font-normal text-zinc-500">{t("en", "signup.optional")}</span>
    </>
  );

  return (
    <main ref={area} className="mx-auto max-w-md px-4 py-16">
      <Heading level={1}>{t("en", "signup.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "promise.line1")} {t("en", "promise.line2")}
      </Text>

      <Card className="mt-8">
        {mode === "details" ? (
          <form onSubmit={(e) => void onStart(e)} className="flex flex-col gap-3">
            <Field
              id="firstName"
              data-focus
              label={t("en", "signup.firstName")}
              required
              autoComplete="given-name"
              value={firstName}
              onChange={setFirstName}
              problem={problem}
            />
            <Field
              id="lastName"
              label={optional(t("en", "signup.lastName"))}
              autoComplete="family-name"
              value={lastName}
              onChange={setLastName}
              problem={problem}
            />
            <Field
              id="dob"
              label={optional(t("en", "signup.birthDate"))}
              type="date"
              autoComplete="bday"
              value={dateOfBirth}
              onChange={setDateOfBirth}
              problem={problem}
            />
            <Field
              id="email"
              label="Email"
              type="email"
              required
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={setEmail}
              problem={problem}
            />
            <button type="submit" disabled={busy} className={MAIN_BUTTON}>
              {busy ? "Sending…" : "Send code"}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void onVerify(e)} className="flex flex-col gap-3">
            <label className="break-words text-sm font-medium" htmlFor="code">
              {t("en", "auth.codeSentTo", { email })}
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
              className="w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-center text-lg tracking-widest dark:border-zinc-700 dark:bg-zinc-900"
            />
            <button
              type="submit"
              disabled={busy || !SignInCode.safeParse(code).success}
              className={MAIN_BUTTON}
            >
              {busy ? "Verifying…" : "Verify and create account"}
            </button>
            <div className="flex flex-wrap justify-between gap-x-4 text-sm">
              <button
                type="button"
                disabled={busy}
                onClick={onChangeDetails}
                className="py-1 underline disabled:opacity-50"
              >
                {t("en", "signup.change")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendCode(true)}
                className="py-1 underline disabled:opacity-50"
              >
                {t("en", "auth.sendNewCode")}
              </button>
            </div>
            <Text role="status" className="break-words text-sm">
              {sentAgain ? t("en", "auth.newCodeSent", { email }) : null}
            </Text>
          </form>
        )}

        {error || accountExists ? (
          <Text role="alert" emphasis="error" className="mt-3 break-words text-sm">
            {accountExists ? (
              <>
                {t("en", "signup.accountExists", { email })}{" "}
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
