import { t } from "@familia/copy";
import { color, radius, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { openWebsite, SUPPORT_EMAIL, writeToSupport } from "../lib/website";

import { SignOutButton } from "./SignOutButton";

import type { AccountState } from "../lib/account";

// In place of the tabs, for someone whose account can't be used, or not yet.

/** Says why it still can't be used, or null if it can. */
type Check = () => Promise<string | null>;

export function AccountNotReadyScreen({
  state,
  check,
}: {
  state: Exclude<AccountState, "ready">;
  check: Check;
}) {
  if (state === "restricted") {
    return (
      <Screen
        title={t("en", "closed.restricted.title")}
        texts={[t("en", "closed.restricted"), t("en", "closed.restricted.kept")]}
        checkLabel={t("en", "phone.checkAgain")}
        check={check}
      >
        <Support />
      </Screen>
    );
  }
  if (state === "consent_withdrawn") {
    return (
      <Screen
        title={t("en", "closed.withdrawn.title")}
        texts={[t("en", "closed.withdrawn"), t("en", "phone.agreeAgain")]}
        checkLabel={t("en", "phone.checkAgain")}
        check={check}
      >
        <OpenWebsite page="/home" />
        <Support />
      </Screen>
    );
  }
  if (state === "needs_guardian") {
    return (
      <Screen
        title={t("en", "phone.guardian.title")}
        texts={[t("en", "phone.guardian")]}
        checkLabel={t("en", "phone.checkAgain")}
        check={check}
      >
        <OpenWebsite page="/setup/guardian" />
      </Screen>
    );
  }
  return (
    <Screen
      title={t("en", "phone.finish.title")}
      texts={[t("en", "phone.finish")]}
      checkLabel={t("en", "phone.checkAgain")}
      check={check}
    >
      <OpenWebsite page="/setup/account" />
    </Screen>
  );
}

/** When we couldn't ask whether the account can be used. */
export function AccountUnknownScreen({ why, check }: { why: string; check: Check }) {
  return (
    <Screen
      title={t("en", "nav.home")}
      texts={[why]}
      checkLabel={t("en", "page.tryAgain")}
      // Why is above already.
      check={async () => ((await check()) ? t("en", "phone.stillFailed") : null)}
    />
  );
}

function Screen({
  title,
  texts,
  checkLabel,
  check,
  children,
}: {
  title: string;
  texts: string[];
  checkLabel: string;
  check: Check;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);

  // It takes the place of what was there, which a screen reader doesn't notice.
  useEffect(() => AccessibilityInfo.announceForAccessibility(title), [title]);

  async function onCheck() {
    setBusy(true);
    setAnswer(null);
    const words = await check();
    setAnswer(words);
    setBusy(false);
    // Also if it is the same as before.
    if (words) AccessibilityInfo.announceForAccessibility(words);
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.container}>
      <View accessible accessibilityRole="header">
        <Text variant="h1">{title}</Text>
      </View>
      {texts.map((text) => (
        <Text key={text} style={{ marginTop: space.s3 }}>
          {text}
        </Text>
      ))}
      {children}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPress={() => void onCheck()}
        style={[styles.link, { marginTop: space.s4 }, busy && styles.busy]}
      >
        <Text style={styles.linkText}>{busy ? t("en", "action.checking") : checkLabel}</Text>
      </Pressable>
      {answer ? <Text emphasis="secondary">{answer}</Text> : null}
      <SignOutButton />
    </ScrollView>
  );
}

function OpenWebsite({ page }: { page: "/setup/account" | "/setup/guardian" | "/home" }) {
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void openWebsite(page)}
      style={styles.primary}
    >
      <Text style={styles.primaryText}>{t("en", "phone.openWebsite")}</Text>
    </Pressable>
  );
}

function Support() {
  return (
    <View style={{ marginTop: space.s5 }}>
      <Text variant="h3">{t("en", "support.title")}</Text>
      <Text style={{ marginTop: space.s1 }}>{t("en", "support.write")}</Text>
      <Pressable accessibilityRole="link" onPress={() => void writeToSupport()} style={styles.link}>
        <Text style={styles.linkText}>{SUPPORT_EMAIL}</Text>
      </Pressable>
    </View>
  );
}

/** The least size that is easy to press. */
const MIN_TARGET = 44;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.light.surface0 },
  busy: { opacity: 0.5 },
  container: { padding: space.s4, paddingTop: space.s9 },
  primary: {
    marginTop: space.s5,
    minHeight: MIN_TARGET,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: space.s3,
    borderRadius: radius.md,
    backgroundColor: color.light.textPrimary,
  },
  primaryText: { color: "white" },
  link: { minHeight: MIN_TARGET, justifyContent: "center", alignSelf: "flex-start" },
  linkText: { textDecorationLine: "underline" },
});
