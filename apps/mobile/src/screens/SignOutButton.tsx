import { t } from "@familia/copy";
import { useState } from "react";

import { signOut } from "../lib/api";
import { leftToSend, type Left } from "../lib/glance/outbox";
import { notice } from "../lib/notice";
import { Button } from "../ui/Button";
import { AskSheet } from "../ui/Sheet";

/** How long it tries to send what came from a watch or Siri. */
const TRY_MS = 4000;

/** What they would lose, and what they haven't read. Null if there is nothing to ask. */
function inWords({ waiting, isUnread, mayBeOnWatch }: Left): string | null {
  const lines = [
    waiting === null
      ? t("en", "phone.out.signOut.unsure")
      : waiting > 0 && t("en", "phone.out.signOut.lost", { count: waiting }),
    mayBeOnWatch && t("en", "phone.out.signOut.watch"),
    isUnread && t("en", "phone.out.signOut.unread"),
  ].filter(Boolean);
  return lines.length > 0 ? lines.join("\n") : null;
}

/** It can take a few seconds, until the API knows. */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  /** What of a watch or Siri would be lost, in words, while it asks. */
  const [lost, setLost] = useState<string | null>(null);

  async function end() {
    setBusy(true);
    const told = await signOut();
    setBusy(false);
    setLost(null);
    // Over the sign-in screen, which is there by now.
    if (!told) notice.show(t("en", "phone.ui.signedOutHere"), t("en", "auth.signedOutHereOnly"));
  }
  async function onPress() {
    setBusy(true);
    const text = inWords(await leftToSend(TRY_MS));
    if (text === null) return end();
    setBusy(false);
    setLost(text);
  }

  return (
    <>
      <Button
        look="second"
        busy={busy}
        busyLabel={t("en", "phone.signingOut")}
        label={t("en", "action.signOut")}
        onPress={() => void onPress()}
      />
      <AskSheet
        isOpen={lost !== null}
        title={t("en", "action.signOut")}
        text={lost ?? undefined}
        yes={t("en", "action.signOut")}
        no={t("en", "action.notNow")}
        busy={busy}
        onYes={() => void end()}
        onNo={() => setLost(null)}
      />
    </>
  );
}
