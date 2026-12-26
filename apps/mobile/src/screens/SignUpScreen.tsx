import { t } from "@familia/copy";
import { canBeSeen, SignInCode } from "@familia/domain";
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
import { whyNotSent, whyRefused, whyTooLong } from "../lib/why-failed";

type Mode = "details" | "code";

type Props = {
  onSwitchToSignIn: () => void;
};

export function SignUpScreen({ onSwitchToSignIn }: Props) {
  const [mode, setMode] = useState<Mode>("details");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lastNameLabel = `${t("en", "signup.lastName")} ${t("en", "signup.optional")}`;
  const codeComplete = SignInCode.safeParse(code).success;

  /** Before a code is sent, because the API would refuse these only together with it. */
  function problem(): string | null {
    if (!canBeSeen(firstName)) return t("en", "signup.noName");
    return (
      whyTooLong(t("en", "signup.firstName"), firstName, "personName") ??
      whyTooLong(t("en", "signup.lastName"), lastName, "personName")
    );
  }

  async function onStart(again = false) {
    if (!firstName || !email) return;
    const wrong = problem();
    if (wrong) {
      Alert.alert(t("en", "signup.onPhone"), wrong);
      return;
    }
    setBusy(true);
    try {
      const res = await api.startSignup(email);
      setChallengeId(res.challengeId);
      setCode("");
      setMode("code");
      if (again) Alert.alert(t("en", "signup.onPhone"), t("en", "auth.newCodeSent", { email }));
    } catch (err) {
      Alert.alert(
        t("en", "signup.onPhone"),
        await whyNotSent(err, { again, otherwise: t("en", "signup.startFailed") }),
      );
    } finally {
      setBusy(false);
    }
  }

  async function onVerify() {
    if (!challengeId || !codeComplete) return;
    setBusy(true);
    try {
      const res = await api.verifySignup({
        challengeId,
        code,
        firstName: firstName.trim(),
        lastName: lastName.trim() || undefined,
      });
      await setSession({
        userId: res.userId,
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
      });
    } catch (err) {
      Alert.alert(t("en", "signup.onPhone"), whyRefused(err, email));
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
        <Text variant="h1">{t("en", "signup.title")}</Text>
        <Text emphasis="secondary" style={{ marginTop: space.s2 }}>
          {t("en", "promise.line1")} {t("en", "promise.line2")}
        </Text>

        <Card style={{ marginTop: space.s5 }}>
          {mode === "details" ? (
            <>
              <Text variant="label">{t("en", "signup.firstName")}</Text>
              <TextInput
                accessibilityLabel={t("en", "signup.firstName")}
                value={firstName}
                onChangeText={setFirstName}
                autoComplete="given-name"
                editable={!busy}
                style={styles.input}
              />
              <Text variant="label" style={{ marginTop: space.s3 }}>
                {lastNameLabel}
              </Text>
              <TextInput
                accessibilityLabel={lastNameLabel}
                value={lastName}
                onChangeText={setLastName}
                autoComplete="family-name"
                editable={!busy}
                style={styles.input}
              />
              <Text variant="label" style={{ marginTop: space.s3 }}>
                Email
              </Text>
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
                disabled={busy || !firstName || !email}
                onPress={() => void onStart()}
                style={[styles.primary, (busy || !firstName || !email) && styles.primaryDisabled]}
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
              <Text variant="label">{t("en", "auth.codeSentTo", { email })}</Text>
              <TextInput
                accessibilityLabel={t("en", "auth.codeSentTo", { email })}
                value={code}
                onChangeText={setCode}
                autoComplete="one-time-code"
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!busy}
                style={[styles.input, styles.codeInput]}
                maxLength={40}
              />
              <Pressable
                disabled={busy || !codeComplete}
                onPress={() => void onVerify()}
                style={[styles.primary, (busy || !codeComplete) && styles.primaryDisabled]}
              >
                {busy ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Text style={styles.primaryText}>Verify and create account</Text>
                )}
              </Pressable>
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
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => setMode("details")}
                style={{ marginTop: space.s2 }}
              >
                <Text emphasis="secondary" style={styles.linkText}>
                  {t("en", "signup.change")}
                </Text>
              </Pressable>
            </>
          )}
        </Card>

        <View style={{ marginTop: space.s6, alignItems: "center" }}>
          <Pressable onPress={onSwitchToSignIn}>
            <Text emphasis="secondary" style={styles.linkText}>
              Already have an account? Sign in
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
