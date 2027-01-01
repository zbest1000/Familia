import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { emailToRead } from "../lib/email";
import { openWebsite, SUPPORT_EMAIL, writeToSupport } from "../lib/website";
import { Button, ICONS, Loading, Part, Row, Rows, Screen, Signed, Text } from "../ui";

import { useIsLong, useKeptCard, useOpenCard } from "./me/KeptCard";
import { SignOutButton } from "./SignOutButton";

import type { AccountState } from "../lib/account";

// In place of the tabs, for someone whose account can't be used, or not yet. No sky here: these
// pages are serious.

/** Says why it still can't be used, or null if it can. */
type Check = () => Promise<string | null>;

export function AccountNotReadyScreen({
  state,
  check,
}: {
  state: Exclude<AccountState, "ready">;
  check: Check;
}) {
  const again = { checkLabel: t("en", "phone.checkAgain"), check };
  if (state === "restricted") {
    return (
      <Instead
        {...again}
        title={t("en", "closed.restricted.title")}
        texts={[t("en", "closed.restricted"), t("en", "closed.restricted.kept")]}
        needsSupport
      />
    );
  }
  if (state === "consent_withdrawn") {
    return (
      <Instead
        {...again}
        title={t("en", "closed.withdrawn.title")}
        texts={[t("en", "closed.withdrawn"), t("en", "phone.agreeAgain")]}
        page="/home"
        asksSupport
      />
    );
  }
  if (state === "needs_guardian") {
    return (
      <Instead
        {...again}
        title={t("en", "phone.guardian.title")}
        texts={[t("en", "phone.guardian")]}
        page="/setup/guardian"
      />
    );
  }
  return (
    <Instead
      {...again}
      title={t("en", "phone.finish.title")}
      texts={[t("en", "phone.finish")]}
      page="/setup/account"
    />
  );
}

/**
 * While the app asks who is signed in. With a bad connection that can take a minute, so after a
 * while it says so. It looks like the page that comes if there is no answer at all.
 */
export function AccountLoadingScreen({ check }: { check: Check }) {
  const { wasOpen } = useOpenCard();
  const isLong = useIsLong();
  if (!isLong && !wasOpen) return <Loading />;
  return (
    <Instead
      title={t("en", "phone.acct.title")}
      texts={[t("en", "phone.acct.slow")]}
      checkLabel={t("en", "page.tryAgain")}
      check={check}
      isWaiting
    />
  );
}

/** When we couldn't ask whether the account can be used. */
export function AccountUnknownScreen({ why, check }: { why: string; check: Check }) {
  const { wasOpen } = useOpenCard();
  // It is here again because they closed the card. The connection may have come back meanwhile.
  const now = useRef(check);
  now.current = check;
  useEffect(() => {
    if (wasOpen) void now.current();
  }, [wasOpen]);
  return (
    <Instead
      title={t("en", "phone.acct.title")}
      texts={[<Signed key="why" lines={ICONS.noConnection} text={why} />]}
      checkLabel={t("en", "page.tryAgain")}
      // Why is above already.
      check={async () => ((await check()) ? t("en", "phone.stillFailed") : null)}
    />
  );
}

type Props = {
  title: string;
  /** What happened, and what to do. */
  texts: ReactNode[];
  checkLabel: string;
  check: Check;
  /** Where on the website it goes on. */
  page?: "/setup/account" | "/setup/guardian" | "/home";
  /** Support can help too. */
  asksSupport?: boolean;
  /** Only support can help, so that is the main button. */
  needsSupport?: boolean;
  /** The app still waits for an answer, so there is nothing that they must do. */
  isWaiting?: boolean;
};

function Instead({
  title,
  texts,
  checkLabel,
  check,
  page,
  asksSupport,
  needsSupport,
  isWaiting,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const kept = useKeptCard();
  const { open } = useOpenCard();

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
    <Screen is="alone" title={title} resetOn="account" parts>
      <View style={styles.near}>
        {texts.map((text) => (typeof text === "string" ? <Text key={text}>{text}</Text> : text))}
        <View style={styles.ways}>
          {page ? (
            <Button
              role="link"
              label={t("en", "phone.openWebsite")}
              onPress={() => void openWebsite(page)}
            />
          ) : null}
          {needsSupport ? (
            <View style={styles.support}>
              <Button
                role="link"
                label={t("en", "phone.acct.support")}
                onPress={() => void writeToSupport()}
              />
              {/* To copy, on a phone without an email app. So it is the address itself. */}
              <Text selectable emphasis="secondary">
                {SUPPORT_EMAIL}
              </Text>
            </View>
          ) : null}
          <Button
            look={page || needsSupport || isWaiting ? "second" : "main"}
            busy={busy}
            busyLabel={t("en", "action.checking")}
            label={checkLabel}
            onPress={() => void onCheck()}
          />
        </View>
        {answer ? <Text strong>{answer}</Text> : null}
      </View>
      {kept ? (
        <Rows>
          <Row
            kind="emergency"
            title={t("en", "phone.card.openOffline")}
            onPress={() => open(kept)}
          />
        </Rows>
      ) : null}
      {asksSupport ? (
        <Part title={t("en", "support.title")}>
          <Button
            look="quiet"
            role="link"
            label={t("en", "phone.acct.support.to", { email: emailToRead(SUPPORT_EMAIL) })}
            accessibilityLabel={t("en", "phone.acct.support.to", { email: SUPPORT_EMAIL })}
            onPress={() => void writeToSupport()}
          />
        </Part>
      ) : null}
      <SignOutButton />
    </Screen>
  );
}

const styles = StyleSheet.create({
  near: { gap: space.s4 },
  ways: { gap: space.s3, paddingTop: space.s1 },
  support: { gap: space.s2 },
});
