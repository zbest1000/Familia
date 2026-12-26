import { t } from "@familia/copy";
import { SecondStepCode, SignInCode } from "@familia/domain";
import { isEmailUnavailable, secondStepProblem, type SessionTokens } from "@familia/sdk";
import { color, fontSize, radius, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { api, setSession } from "../lib/api";

type Mode = "email" | "code" | "secondStep";

type Props = {
  onSwitchToSignUp: () => void;
};

export function SignInScreen({ onSwitchToSignUp }: Props) {
  const [mode, setMode] = useState<Mode>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const secondStep = mode === "secondStep";
  const codeComplete = (secondStep ? SecondStepCode : SignInCode).safeParse(code).success;

  function startAgain() {
    setMode("email");
    setCode("");
    setChallengeId(null);
  }

  const finish = (tokens: SessionTokens) =>
    setSession({
      userId: tokens.userId,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });

  async function onStart() {
    if (!email) return;
    setBusy(true);
    try {
      const res = await api.startSignin(email);
      setChallengeId(res.challengeId);
      setMode("code");
    } catch (err) {
      Alert.alert(
        t("en", "auth.signin.title"),
        (await isEmailUnavailable(err))
          ? t("en", "auth.codeNotSent")
          : "Couldn't start sign-in. Check the email and try again.",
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
    } catch {
      Alert.alert(
        t("en", "auth.signin.title"),
        "That code didn't work. Try again, or request a new one.",
      );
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
      Alert.alert(t("en", "auth.signin.title"), t("en", `secondStep.problem.${problem}`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: color.light.surface0 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text variant="h1">Welcome back</Text>
        <Text emphasis="secondary" style={{ marginTop: space.s2 }}>
          {secondStep
            ? t("en", "auth.secondStep.hint")
            : "Enter the email you used to sign up. We'll send a one-time code."}
        </Text>

        <Card style={{ marginTop: space.s5 }}>
          {mode === "email" ? (
            <>
              <Text variant="label">Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                editable={!busy}
                style={styles.input}
              />
              <Pressable
                disabled={busy || !email}
                onPress={() => void onStart()}
                style={[styles.primary, (busy || !email) && styles.primaryDisabled]}
              >
                {busy ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={styles.primaryText}>Send code</Text>
                )}
              </Pressable>
            </>
          ) : (
            <>
              <Text variant="label">
                {secondStep
                  ? t("en", "auth.secondStep.label")
                  : t("en", "auth.codeSentTo", { email })}
              </Text>
              <TextInput
                value={code}
                onChangeText={setCode}
                autoComplete="one-time-code"
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!busy}
                style={[styles.input, styles.codeInput]}
                maxLength={60}
              />
              <Pressable
                disabled={busy || !codeComplete}
                onPress={() => void (secondStep ? onSecondStep() : onVerify())}
                style={[styles.primary, (busy || !codeComplete) && styles.primaryDisabled]}
              >
                {busy ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={styles.primaryText}>Verify and sign in</Text>
                )}
              </Pressable>
              <Pressable onPress={startAgain} style={{ marginTop: space.s2 }}>
                <Text emphasis="tertiary" style={styles.linkText}>
                  {t("en", "auth.useAnotherEmail")}
                </Text>
              </Pressable>
            </>
          )}
        </Card>

        <View style={{ marginTop: space.s6, alignItems: "center" }}>
          <Pressable onPress={onSwitchToSignUp}>
            <Text emphasis="secondary" style={styles.linkText}>
              New here? Create an account
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: space.s4, paddingTop: space.s9 },
  input: {
    marginTop: space.s2,
    paddingVertical: space.s3,
    paddingHorizontal: space.s3,
    fontSize: fontSize.body,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.light.borderStrong,
    backgroundColor: color.light.surface0,
  },
  codeInput: {
    fontSize: 24,
    textAlign: "center",
    letterSpacing: 6,
  },
  primary: {
    marginTop: space.s4,
    paddingVertical: space.s3,
    borderRadius: radius.md,
    backgroundColor: color.light.textPrimary,
    alignItems: "center",
  },
  primaryDisabled: { opacity: 0.5 },
  primaryText: { color: "white" },
  linkText: { textDecorationLine: "underline" },
});
