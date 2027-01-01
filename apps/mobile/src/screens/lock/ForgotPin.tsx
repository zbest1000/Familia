import { t } from "@familia/copy";
import { useState } from "react";

import { Button } from "../../ui/Button";
import { AskSheet } from "../../ui/Sheet";
import { useKeptCard } from "../me/KeptCard";
import { inWords, useSignOut } from "../SignOutButton";

/**
 * The one way in without the PIN: signing out here, and in again with a code from the email. `isInPages`:
 * behind the PIN. In front of it others can press it too, so it doesn't say there what waits.
 */
export function ForgotPin({ isInPages = false }: { isInPages?: boolean }) {
  const { busy, look, end } = useSignOut();
  const keepsCard = useKeptCard() !== null;
  const [text, setText] = useState<string | null>(null);
  async function ask() {
    // What they haven't read isn't named: it stands on other pages.
    const lost = inWords({ ...(await look()), isUnread: false });
    const words = [
      t("en", "phone.lock.forgot.about"),
      keepsCard && t("en", "phone.lock.forgot.card"),
      lost && (isInPages ? lost : t("en", "phone.lock.forgot.unsaved")),
      t("en", "phone.lock.forgot.typed"),
    ];
    setText(words.filter(Boolean).join("\n"));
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
