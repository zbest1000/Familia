"use client";

import { t } from "@familia/copy";
import { SecondStepCode, SignInCode } from "@familia/domain";
import {
  type FreshAuthMethod,
  freshAuthMethod,
  isEmailUnavailable,
  secondStepProblem,
} from "@familia/sdk";
import { Heading, Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { useRefocus } from "@/lib/refocus";
import { useSession } from "@/lib/session";
import { whyFailed } from "@/lib/why-failed";

type Question = { method: FreshAuthMethod; answer: (confirmed: boolean) => void };

/**
 * For actions that the API allows only shortly after the person proved who they
 * are. `withFreshAuth` runs one, and if the API refuses, asks for a code and runs
 * it again. It gives null if the person cancels or leaves the page, and throws other errors. Put
 * `freshAuthDialog` anywhere in the page, and call `refocus` (lib/refocus) at the
 * end: the control that had the focus was disabled meanwhile.
 */
export function useFreshAuth(): {
  withFreshAuth: <T>(action: () => Promise<T>) => Promise<{ result: T } | null>;
  freshAuthDialog: ReactNode;
} {
  const [question, setQuestion] = useState<Question | null>(null);
  const here = useRef(false);
  const cancel = useRef<(() => void) | null>(null);

  // Nobody can answer once the page is gone, and the action must not wait for ever.
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      cancel.current?.();
    };
  }, []);

  const withFreshAuth = useCallback(async <T,>(action: () => Promise<T>) => {
    for (;;) {
      try {
        return { result: await action() };
      } catch (err) {
        const method = await freshAuthMethod(err);
        if (!method) throw err;
        if (!here.current) return null;
        const confirmed = await new Promise<boolean>((answer) => {
          cancel.current = () => answer(false);
          setQuestion({ method, answer });
        });
        setQuestion(null);
        if (!confirmed) return null;
      }
    }
  }, []);

  return {
    withFreshAuth,
    freshAuthDialog: question ? <FreshAuthDialog {...question} /> : null,
  };
}

function FreshAuthDialog({ method: firstMethod, answer }: Question) {
  const { user } = useSession();
  const { area: dialog, refocus } = useRefocus<HTMLDialogElement>();
  const [method, setMethod] = useState(firstMethod);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keeps the focus inside, and makes Escape cancel.
  useEffect(() => dialog.current?.showModal(), [dialog]);

  const needsEmail = method === "email" && !challengeId;
  const complete = (method === "totp" ? SecondStepCode : SignInCode).safeParse(code).success;

  async function attempt(run: () => Promise<void>, explain: (err: unknown) => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (err) {
      // The second step was turned on or off on another device meanwhile.
      const other = await freshAuthMethod(err);
      if (other) setMethod(other);
      setChallengeId((id) => (other ? null : id));
      setCode("");
      setError(other ? null : whyFailed(err, await explain(err)));
    } finally {
      setBusy(false);
      refocus();
    }
  }

  const sendCode = () =>
    attempt(
      async () => {
        setChallengeId((await api.startFreshAuth()).challengeId);
        setCode("");
      },
      async (err) =>
        t("en", (await isEmailUnavailable(err)) ? "auth.codeNotSent" : "fresh.email.unknown"),
    );

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void attempt(
      async () => {
        await api.confirmFreshAuth(
          method === "totp" ? { method, code } : { method, challengeId: challengeId ?? "", code },
        );
        answer(true);
      },
      async (err) => {
        const problem = await secondStepProblem(err, code);
        return method === "email" && problem !== "unknown"
          ? t("en", "fresh.email.wrongCode")
          : t("en", `secondStep.problem.${problem}`);
      },
    );
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="fresh-title"
      onClose={() => answer(false)}
      className="w-[calc(100%-2rem)] max-w-md rounded-xl border border-zinc-200 bg-white p-5 text-zinc-900 shadow-lg backdrop:bg-black/50"
    >
      <Heading level={2} id="fresh-title">
        {t("en", "fresh.title")}
      </Heading>
      <Text emphasis="secondary" className="mt-2 text-sm">
        {t("en", "fresh.why")}{" "}
        {method === "totp"
          ? t("en", "auth.secondStep.hint")
          : needsEmail
            ? t("en", "fresh.email.intro", { email: user.email ?? "" })
            : null}
      </Text>

      {needsEmail ? (
        <button
          type="button"
          data-focus
          disabled={busy}
          onClick={() => void sendCode()}
          className="mt-4 w-full rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {t("en", busy ? "fresh.sending" : "fresh.email.send")}
        </button>
      ) : (
        <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3">
          <label htmlFor="fresh-code" className="text-sm font-medium">
            {method === "totp"
              ? t("en", "auth.secondStep.label")
              : t("en", "auth.codeSentTo", { email: user.email ?? "" })}
          </label>
          <input
            id="fresh-code"
            data-focus
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-center text-lg tracking-wide"
          />
          <button
            type="submit"
            disabled={busy || !complete}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {t("en", busy ? "fresh.checking" : "action.confirm")}
          </button>
        </form>
      )}

      {error ? (
        <Text role="alert" emphasis="error" className="mt-3 text-sm">
          {error}
        </Text>
      ) : null}

      <div className="mt-4 flex flex-wrap justify-between gap-x-4 text-sm">
        <button type="button" onClick={() => dialog.current?.close()} className="py-1 underline">
          {t("en", "action.cancel")}
        </button>
        {method === "email" && challengeId ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendCode()}
            className="py-1 underline disabled:opacity-50"
          >
            {t("en", "fresh.email.again")}
          </button>
        ) : null}
      </div>
    </dialog>
  );
}
