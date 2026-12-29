import { t } from "@familia/copy";
import { SecondStepCode, SignInCode } from "@familia/domain";
import { freshAuthMethod, secondStepProblem, type FreshAuthMethod } from "@familia/sdk";
import { Card, Text } from "@familia/ui-mobile";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo } from "react-native";

import { Button, Heading, Problem, TextField, useBack } from "../../ui";
import { api } from "../api";
import { useMe } from "../signed-in";
import { whyFailed, whyNotSent } from "../why-failed";

type Question = { method: FreshAuthMethod; answer: (confirmed: boolean) => void };

/**
 * For actions that the API allows only shortly after the person proved who they are.
 * `withFreshAuth` runs one, and if the API refuses, asks for a code and runs it again. It gives
 * null if the person cancels or leaves the screen, and throws other errors.
 *
 * `freshAuth` is the question. While it is there, show it in place of everything else.
 */
export function useFreshAuth(): {
  withFreshAuth: <T>(action: () => Promise<T>) => Promise<{ result: T } | null>;
  freshAuth: ReactNode;
} {
  const [question, setQuestion] = useState<Question | null>(null);
  const isHere = useRef(false);
  const cancel = useRef<(() => void) | null>(null);

  // Nobody can answer once the screen is gone, and the action must not wait for ever.
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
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
        if (!isHere.current) return null;
        const confirmed = await new Promise<boolean>((answer) => {
          cancel.current = () => answer(false);
          setQuestion({ method, answer });
        });
        cancel.current = null;
        if (isHere.current) setQuestion(null);
        if (!confirmed) return null;
      }
    }
  }, []);

  return { withFreshAuth, freshAuth: question ? <Ask {...question} /> : null };
}

function Ask({ method: firstMethod, answer }: Question) {
  const email = useMe().email ?? "";
  const [method, setMethod] = useState(firstMethod);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // The Back button of Android closes the question, not the screen.
  useBack(() => {
    answer(false);
    return true;
  });
  useEffect(() => AccessibilityInfo.announceForAccessibility(t("en", "fresh.title")), []);

  const needsEmail = method === "email" && !challengeId;
  const isComplete = (method === "totp" ? SecondStepCode : SignInCode).safeParse(code).success;

  async function attempt(run: () => Promise<void>, explain: (err: unknown) => Promise<string>) {
    setBusy(true);
    setProblem(null);
    try {
      await run();
    } catch (err) {
      // The second step was turned on or off on another device meanwhile.
      const other = await freshAuthMethod(err);
      if (other) {
        setMethod(other);
        setChallengeId(null);
      }
      const why = other ? null : await explain(err);
      setCode("");
      setProblem(why);
      if (why) AccessibilityInfo.announceForAccessibility(why);
    }
    setBusy(false);
  }

  const sendCode = () =>
    attempt(
      async () => {
        setChallengeId((await api.startFreshAuth()).challengeId);
        setCode("");
      },
      (err) =>
        whyNotSent(err, { again: challengeId !== null, otherwise: t("en", "fresh.email.unknown") }),
    );

  const confirm = () =>
    attempt(
      async () => {
        await api.confirmFreshAuth(
          method === "totp" ? { method, code } : { method, challengeId: challengeId ?? "", code },
        );
        answer(true);
      },
      async (err) => {
        const found = await secondStepProblem(err, code);
        const key =
          method === "email" && found !== "unknown"
            ? ("fresh.email.wrongCode" as const)
            : (`secondStep.problem.${found}` as const);
        return whyFailed(err, t("en", key));
      },
    );

  return (
    <Card style={{ gap: 16 }}>
      <Heading>{t("en", "fresh.title")}</Heading>
      <Text>{t("en", "fresh.why")}</Text>
      {needsEmail ? (
        <>
          <Text>{t("en", "fresh.email.intro", { email })}</Text>
          <Problem text={problem} />
          <Button
            label={t("en", "fresh.email.send")}
            busy={busy}
            busyLabel={t("en", "fresh.sending")}
            onPress={() => void sendCode()}
          />
        </>
      ) : (
        <>
          {method === "totp" ? <Text>{t("en", "auth.secondStep.hint")}</Text> : null}
          <TextField
            label={
              method === "totp"
                ? t("en", "auth.secondStep.label")
                : t("en", "auth.codeSentTo", { email })
            }
            value={code}
            onChange={setCode}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="one-time-code"
            disabled={busy}
          />
          <Problem text={problem} />
          <Button
            label={t("en", "action.confirm")}
            busy={busy}
            busyLabel={t("en", "fresh.checking")}
            disabled={!isComplete}
            onPress={() => void confirm()}
          />
          {method === "email" ? (
            <Button
              look="quiet"
              label={t("en", "fresh.email.again")}
              disabled={busy}
              onPress={() => void sendCode()}
            />
          ) : null}
        </>
      )}
      <Button
        look="quiet"
        label={t("en", "action.cancel")}
        disabled={busy}
        onPress={() => answer(false)}
      />
    </Card>
  );
}
