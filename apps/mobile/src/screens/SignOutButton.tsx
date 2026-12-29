import { t } from "@familia/copy";
import { useState } from "react";

import { signOut } from "../lib/api";
import { leftToSend } from "../lib/glance/outbox";
import { notice } from "../lib/notice";
import { Button } from "../ui/Button";
import { AskSheet } from "../ui/Sheet";

/** How long it tries to send what came from a watch or Siri. */
const TRY_MS = 4000;

/** It can take a few seconds, until the API knows. */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  /** How many from a watch or Siri would be lost. Not 0 while it asks. */
  const [left, setLeft] = useState(0);

  async function end() {
    setBusy(true);
    const told = await signOut();
    setBusy(false);
    setLeft(0);
    // Over the sign-in screen, which is there by now.
    if (!told) notice.show(t("en", "phone.ui.signedOutHere"), t("en", "auth.signedOutHereOnly"));
  }
  async function onPress() {
    setBusy(true);
    const count = await leftToSend(TRY_MS);
    if (count === 0) return end();
    setBusy(false);
    setLeft(count);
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
        isOpen={left > 0}
        title={t("en", "action.signOut")}
        text={t("en", "phone.out.signOut.lost", { count: left })}
        yes={t("en", "action.signOut")}
        no={t("en", "action.notNow")}
        busy={busy}
        onYes={() => void end()}
        onNo={() => setLeft(0)}
      />
    </>
  );
}
