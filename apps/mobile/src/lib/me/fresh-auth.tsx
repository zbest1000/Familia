import { t } from "@familia/copy";
import { SecondStepCode, SignInCode } from "@familia/domain";
import { freshAuthMethod, secondStepProblem, type FreshAuthMethod } from "@familia/sdk";
import { space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Keyboard, StyleSheet, View } from "react-native";

import { Button, Heading, Problem, Said, useBack, usePage, useScreenReader } from "../../ui";
import { api } from "../api";
import { useErrand } from "../lock/away";
import { useMe } from "../signed-in";
import { whyFailed, whyNotSent } from "../why-failed";

import { CODE, CodeField, SentTo, useWrongCode } from "./code-field";
import { failureOf, looksLike, type Failure } from "./no-answer";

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
  // From here, so that it is known before there is a question.
  const isHeard = useScreenReader();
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

  return { withFreshAuth, freshAuth: question ? <Ask {...question} isHeard={isHeard} /> : null };
}

/** How long the phone needs to take a sheet away, in milliseconds. */
const SHEET_GOES = 400;

type Wrong = { text: string; is: "code" | Failure };

function Ask({ method: firstMethod, answer, isHeard }: Question & { isHeard: boolean }) {
  const email = useMe().email ?? "";
  const { showField } = usePage();
  const [method, setMethod] = useState(firstMethod);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  // The code is in another app, and the question is nowhere else.
  useErrand(true);
  // Back closes the question, not the screen.
  useBack(() => {
    answer(false);
    return true;
  }, true);
  useEffect(() => AccessibilityInfo.announceForAccessibility(t("en", "fresh.title")), []);

  const needsEmail = method === "email" && !challengeId;
  const isComplete = (method === "totp" ? SecondStepCode : SignInCode).safeParse(code).success;
  const wrongCode = wrong?.is === "code" ? wrong.text : null;
  useWrongCode(wrongCode);
  // As when they sign in: the keyboard comes with the field, but not for someone who listens. Where
  // this is the first thing asked, the sheet that led here may still be going away, and Android opens
  // no keyboard until it has. So it asks once more then.
  const isFirst = useRef(true);
  useEffect(() => {
    const mayFollowSheet = isFirst.current;
    isFirst.current = false;
    if (needsEmail || isHeard) return undefined;
    showField(CODE, "");
    if (!mayFollowSheet) return undefined;
    const wait = setTimeout(() => {
      if (!Keyboard.isVisible()) showField(CODE, "");
    }, SHEET_GOES);
    return () => clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for each new field
  }, [needsEmail, method]);

  async function attempt(run: () => Promise<void>, explain: (err: unknown) => Promise<Wrong>) {
    if (busy) return;
    setBusy(true);
    setWrong(null);
    setSaid(null);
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
      setWrong(why);
      // A wrong code is said with its field.
      if (why && why.is !== "code") AccessibilityInfo.announceForAccessibility(why.text);
    }
    setBusy(false);
  }

  const sendCode = () =>
    attempt(
      async () => {
        const again = challengeId !== null;
        setChallengeId((await api.startFreshAuth()).challengeId);
        setCode("");
        if (again) setSaid(t("en", "phone.acct.code.newSent"));
        else AccessibilityInfo.announceForAccessibility(t("en", "auth.codeSentTo", { email }));
      },
      async (err) => ({
        text: await whyNotSent(err, {
          again: challengeId !== null,
          otherwise: t("en", "fresh.email.unknown"),
        }),
        is: failureOf(err),
      }),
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
        return {
          text: whyFailed(err, t("en", key)),
          is: found === "unknown" ? failureOf(err) : "code",
        };
      },
    );

  const problem =
    wrong && wrong.is !== "code" ? <Problem text={wrong.text} {...looksLike(wrong.is)} /> : null;
  const cancel = (
    <Button
      look="quiet"
      label={t("en", "action.cancel")}
      disabled={busy}
      onPress={() => answer(false)}
    />
  );
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "fresh.title")}</Heading>
      <Text>{t("en", "fresh.why")}</Text>
      {needsEmail ? (
        <>
          <SentTo words={t("en", "phone.acct.confirm.emailTo")} email={email} />
          {problem}
          <Button
            label={t("en", "fresh.email.send")}
            busy={busy}
            busyLabel={t("en", "fresh.sending")}
            onPress={() => void sendCode()}
          />
          {cancel}
        </>
      ) : (
        <>
          {method === "totp" ? (
            <Text>{t("en", "auth.secondStep.hint")}</Text>
          ) : (
            <SentTo words={t("en", "phone.acct.code.sentTo")} email={email} />
          )}
          <CodeField
            label={t("en", method === "totp" ? "auth.secondStep.label" : "phone.acct.code.label")}
            value={code}
            onChange={(text) => {
              // It stays as it was sent.
              if (busy) return;
              setCode(text);
              setWrong(null);
            }}
            onReturn={() => {
              if (isComplete) void confirm();
            }}
            problem={wrongCode}
          />
          {problem}
          <Said text={said} />
          <Button
            label={t("en", "action.confirm")}
            busy={busy}
            busyLabel={t("en", "fresh.checking")}
            disabled={!isComplete}
            onPress={() => void confirm()}
          />
          <View style={styles.ways}>
            {method === "email" ? (
              <Button
                look="quiet"
                label={t("en", "fresh.email.again")}
                disabled={busy}
                onPress={() => void sendCode()}
              />
            ) : null}
            {cancel}
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s4 },
  ways: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s6 },
});
