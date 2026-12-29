import { t } from "@familia/copy";
import { Text } from "@familia/ui-mobile";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, View } from "react-native";

import { openWebsite, SUPPORT_EMAIL, writeToSupport } from "../lib/website";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";

import { KeptCard } from "./me/KeptCard";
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
      <Instead
        title={t("en", "closed.restricted.title")}
        texts={[t("en", "closed.restricted"), t("en", "closed.restricted.kept")]}
        checkLabel={t("en", "phone.checkAgain")}
        check={check}
      >
        <Support />
      </Instead>
    );
  }
  if (state === "consent_withdrawn") {
    return (
      <Instead
        title={t("en", "closed.withdrawn.title")}
        texts={[t("en", "closed.withdrawn"), t("en", "phone.agreeAgain")]}
        checkLabel={t("en", "phone.checkAgain")}
        check={check}
      >
        <OpenWebsite page="/home" />
        <Support />
      </Instead>
    );
  }
  if (state === "needs_guardian") {
    return (
      <Instead
        title={t("en", "phone.guardian.title")}
        texts={[t("en", "phone.guardian")]}
        checkLabel={t("en", "phone.checkAgain")}
        check={check}
      >
        <OpenWebsite page="/setup/guardian" />
      </Instead>
    );
  }
  return (
    <Instead
      title={t("en", "phone.finish.title")}
      texts={[t("en", "phone.finish")]}
      checkLabel={t("en", "phone.checkAgain")}
      check={check}
    >
      <OpenWebsite page="/setup/account" />
    </Instead>
  );
}

/** When we couldn't ask whether the account can be used. */
export function AccountUnknownScreen({ why, check }: { why: string; check: Check }) {
  return (
    <Instead
      title={t("en", "nav.home")}
      texts={[why]}
      checkLabel={t("en", "page.tryAgain")}
      // Why is above already.
      check={async () => ((await check()) ? t("en", "phone.stillFailed") : null)}
    >
      <KeptCard />
    </Instead>
  );
}

function Instead({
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
    <Screen is="alone">
      <View accessible accessibilityRole="header">
        <Text variant="h1">{title}</Text>
      </View>
      {texts.map((text) => (
        <Text key={text}>{text}</Text>
      ))}
      {children}
      <Button
        look="second"
        busy={busy}
        busyLabel={t("en", "action.checking")}
        label={checkLabel}
        onPress={() => void onCheck()}
      />
      {answer ? <Text emphasis="secondary">{answer}</Text> : null}
      <SignOutButton />
    </Screen>
  );
}

function OpenWebsite({ page }: { page: "/setup/account" | "/setup/guardian" | "/home" }) {
  return (
    <Button
      role="link"
      label={t("en", "phone.openWebsite")}
      onPress={() => void openWebsite(page)}
    />
  );
}

function Support() {
  return (
    <View>
      <Text variant="h3">{t("en", "support.title")}</Text>
      <Text>{t("en", "support.write")}</Text>
      <Button
        look="quiet"
        role="link"
        label={SUPPORT_EMAIL}
        onPress={() => void writeToSupport()}
      />
    </View>
  );
}
