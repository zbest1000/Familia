import { t } from "@familia/copy";
import { SecondStepCode, SignInCode } from "@familia/domain";
import { secondStepProblem, type SessionTokens } from "@familia/sdk";
import { space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import { api, setSession } from "../lib/api";
import { useBack } from "../lib/use-back";
import { openWebsite } from "../lib/website";
import { whyFailed, whyNotSent, whyRefused } from "../lib/why-failed";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { TextField } from "../ui/TextField";

type Mode = "email" | "code" | "secondStep";

export function SignInScreen() {
  const [mode, setMode] = useState<Mode>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const secondStep = mode === "secondStep";
  const codeComplete = (secondStep ? SecondStepCode : SignInCode).safeParse(code).success;

  const codeLabel = secondStep
    ? t("en", "auth.secondStep.label")
    : t("en", "auth.codeSentTo", { email });

  // With the code on its way, the field says where it went. That is all there is to know.
  const intro = secondStep
    ? t("en", "auth.secondStep.hint")
    : mode === "email"
      ? t("en", "phone.signin.intro")
      : null;

  function startAgain() {
    setMode("email");
    setCode("");
    setChallengeId(null);
  }

  // From the code to the email. From there it leaves the app, as usual.
  useBack(() => {
    if (mode === "email") return false;
    if (!busy) startAgain();
    return true;
  });

  const finish = (tokens: SessionTokens) =>
    setSession({
      userId: tokens.userId,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });

  async function onStart(again = false) {
    if (!email) return;
    setBusy(true);
    try {
      const res = await api.startSignin(email);
      setChallengeId(res.challengeId);
      setCode("");
      setMode("code");
      if (again) {
        Alert.alert(t("en", "auth.signin.title"), t("en", "auth.newCodeSent", { email }));
      }
    } catch (err) {
      Alert.alert(
        t("en", "auth.signin.title"),
        await whyNotSent(err, { again, otherwise: t("en", "auth.startFailed") }),
      );
    } finally {
      setBusy(false);
    }
  }

  async function onVerify() {
    if (!challengeId || !codeComplete) return;
    setBusy(true);
    try {
      const res = await api.verifySignin({ challengeId, code });
      if ("secondStep" in res) {
        setChallengeId(res.challengeId);
        setCode("");
        setMode("secondStep");
        return;
      }
      await finish(res);
    } catch (err) {
      Alert.alert(t("en", "auth.signin.title"), await whyRefused(err));
    } finally {
      setBusy(false);
    }
  }

  async function onSecondStep() {
    if (!challengeId || !codeComplete) return;
    setBusy(true);
    try {
      await finish(await api.finishSignin({ challengeId, code }));
    } catch (err) {
      const problem = await secondStepProblem(err, code);
      if (problem === "sign_in_again") startAgain();
      else setCode("");
      Alert.alert(
        t("en", "auth.signin.title"),
        whyFailed(err, t("en", `secondStep.problem.${problem}`)),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen is="alone" title={t("en", "phone.signin.title")} {...(intro && { intro })}>
      {mode === "email" ? (
        <Card style={styles.card}>
          <TextField
            label={t("en", "phone.signin.email")}
            value={email}
            onChange={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            disabled={busy}
          />
          <Button
            label={t("en", "phone.signin.sendCode")}
            busy={busy}
            disabled={!email}
            onPress={() => void onStart()}
            style={styles.wide}
          />
        </Card>
      ) : (
        <Card style={styles.card}>
          <TextField
            label={codeLabel}
            value={code}
            onChange={setCode}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            autoCorrect={false}
            disabled={busy}
            maxLength={60}
          />
          <Button
            label={t("en", "phone.signin.verify")}
            busy={busy}
            disabled={!codeComplete}
            onPress={() => void (secondStep ? onSecondStep() : onVerify())}
            style={styles.wide}
          />
          {secondStep ? null : (
            <Button
              look="quiet"
              label={t("en", "auth.sendNewCode")}
              disabled={busy}
              onPress={() => void onStart(true)}
            />
          )}
          <Button look="quiet" label={t("en", "auth.useAnotherEmail")} onPress={startAgain} />
        </Card>
      )}

      <View style={styles.signUp}>
        <Button
          look="quiet"
          role="link"
          label={t("en", "phone.signin.signUp")}
          onPress={() => void openWebsite("/signup")}
          style={styles.centered}
        />
        <Text variant="bodySmall" emphasis="secondary" style={styles.centeredWords}>
          {t("en", "signup.onWebsite")}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  wide: { alignSelf: "stretch" },
  signUp: { alignItems: "center" },
  centered: { alignSelf: "center" },
  centeredWords: { textAlign: "center" },
});
