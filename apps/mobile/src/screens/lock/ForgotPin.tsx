import { t } from "@familia/copy";
import { useState } from "react";

import { Button } from "../../ui/Button";
import { AskSheet } from "../../ui/Sheet";
import { inWords, useSignOut } from "../SignOutButton";

/** The one way in without the PIN: signing out here, and in again with a code from the email. */
export function ForgotPin() {
  const { busy, look, end } = useSignOut();
  const [text, setText] = useState<string | null>(null);
  async function ask() {
    // What they haven't read stands on pages that are locked, so it isn't named here.
    const lost = inWords({ ...(await look()), isUnread: false });
    setText([t("en", "phone.lock.forgot.about"), lost].filter(Boolean).join("\n"));
  }
  return (
    <>
      <Button
        look="quiet"
        busy={busy && text === null}
        label={t("en", "phone.lock.forgot")}
        onPress={() => void ask()}
        style={{ alignSelf: "center" }}
      />
      <AskSheet
        isOpen={text !== null}
        title={t("en", "phone.lock.forgot.title")}
        text={text ?? undefined}
        look="main"
        yes={t("en", "action.signOut")}
        no={t("en", "phone.lock.forgot.no")}
        busy={busy}
        onYes={() => void end()}
        onNo={() => setText(null)}
      />
    </>
  );
}
