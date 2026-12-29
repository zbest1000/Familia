import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, BackHandler, StyleSheet, View } from "react-native";

import { emailToRead } from "../lib/email";
import { openWebsite, SUPPORT_EMAIL, writeToSupport } from "../lib/website";
import { Button, ICONS, Part, Row, Rows, Screen, Signed, Text } from "../ui";

import { CallNumber } from "./me/CallNumber";
import { Copy, useKeptCard } from "./me/KeptCard";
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

/** When we couldn't ask whether the account can be used. */
export function AccountUnknownScreen({ why, check }: { why: string; check: Check }) {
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
};

function Instead({ title, texts, checkLabel, check, page, asksSupport, needsSupport }: Props) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const kept = useKeptCard();
  const [showsCard, setShowsCard] = useState(false);

  // It takes the place of what was there, which a screen reader doesn't notice.
  useEffect(() => AccessibilityInfo.announceForAccessibility(title), [title]);
  // The Back button of Android closes the card, and not the app. There is no navigator here.
  useEffect(() => {
    if (!showsCard) return undefined;
    const button = BackHandler.addEventListener("hardwareBackPress", () => {
      setShowsCard(false);
      return true;
    });
    return () => button.remove();
  }, [showsCard]);

  async function onCheck() {
    setBusy(true);
    setAnswer(null);
    const words = await check();
    setAnswer(words);
    setBusy(false);
    // Also if it is the same as before.
    if (words) AccessibilityInfo.announceForAccessibility(words);
  }

  // Alone on the page: whoever opens it needs nothing else now. The number to call comes first, as
  // on every page with this card: a call can still work when nothing else does.
  if (kept && showsCard) {
    const close = { look: "second", onPress: () => setShowsCard(false) } as const;
    return (
      <Screen
        is="alone"
        title={t("en", "phone.home.emergency")}
        resetOn="card"
        // There is no arrow, so the way out is at the top too, and not only below all of the card.
        action={
          <Button
            {...close}
            compact
            label={t("en", "phone.acct.card.close")}
            accessibilityLabel={t("en", "phone.card.close")}
          />
        }
        parts
      >
        <CallNumber country={kept.card.country} />
        <Copy copy={kept} />
        <Button {...close} label={t("en", "phone.card.close")} />
      </Screen>
    );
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
            <Button
              role="link"
              label={t("en", "phone.acct.support")}
              onPress={() => void writeToSupport()}
            />
          ) : null}
          <Button
            look={page || needsSupport ? "second" : "main"}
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
            onPress={() => setShowsCard(true)}
          />
        </Rows>
      ) : null}
      {asksSupport || needsSupport ? (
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
});
