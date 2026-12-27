import { t } from "@familia/copy";
import { SecondStepCode, SignInCode } from "@familia/domain";
import { secondStepProblem, type SessionTokens } from "@familia/sdk";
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
import { openWebsite } from "../lib/website";
import { whyFailed, whyNotSent, whyRefused } from "../lib/why-failed";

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
      Alert.alert(t("en", "auth.signin.title"), await whyRefused(err, email));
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
                accessibilityLabel="Email"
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
              <Text variant="label">{codeLabel}</Text>
              <TextInput
                accessibilityLabel={codeLabel}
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
              {secondStep ? null : (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void onStart(true)}
                  style={{ marginTop: space.s2 }}
                >
                  <Text emphasis="secondary" style={styles.linkText}>
                    {t("en", "auth.sendNewCode")}
                  </Text>
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={startAgain}
                style={{ marginTop: space.s2 }}
              >
                <Text emphasis="secondary" style={styles.linkText}>
                  {t("en", "auth.useAnotherEmail")}
                </Text>
              </Pressable>
            </>
          )}
        </Card>

        <View style={{ marginTop: space.s6, alignItems: "center" }}>
          <Pressable
            accessibilityRole="link"
            onPress={() => void openWebsite("/signup")}
            style={styles.signUp}
          >
            <Text emphasis="secondary" style={styles.linkText}>
              New here? Create an account
            </Text>
          </Pressable>
          <Text variant="bodySmall" emphasis="secondary" style={styles.centered}>
            {t("en", "signup.onWebsite")}
          </Text>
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
  centered: { textAlign: "center" },
  signUp: { minHeight: 44, justifyContent: "center" },
  linkText: { textDecorationLine: "underline" },
});
