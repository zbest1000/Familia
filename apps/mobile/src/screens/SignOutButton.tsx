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
export function inWords({ waiting, isUnread, mayBeOnWatch }: Left): string | null {
  const lines = [
    waiting === null
      ? t("en", "phone.out.signOut.unsure")
      : waiting > 0 && t("en", "phone.out.signOut.lost", { count: waiting }),
    mayBeOnWatch && t("en", "phone.out.signOut.watch"),
    isUnread && t("en", "phone.out.signOut.unread"),
  ].filter(Boolean);
  return lines.length > 0 ? lines.join("\n") : null;
}

/** The one way out of the app, for whoever asks first in a way of their own. */
export function useSignOut(): {
  busy: boolean;
  /** Tries to send what waits, and says what would be lost. */
  look: () => Promise<Left>;
  /** It can take a few seconds, until the API knows. */
  end: () => Promise<void>;
} {
  const [busy, setBusy] = useState(false);
  async function whileBusy<T>(job: () => Promise<T>): Promise<T> {
    setBusy(true);
    try {
      return await job();
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    look: () => whileBusy(() => leftToSend(TRY_MS)),
    end: async () => {
      // Over the sign-in screen, which is there by now.
      if (!(await whileBusy(signOut))) {
        notice.show(t("en", "phone.ui.signedOutHere"), t("en", "auth.signedOutHereOnly"));
      }
    },
  };
}

export function SignOutButton({ look: looksLike = "second" }: { look?: "second" | "quiet" }) {
  const { busy, look, end } = useSignOut();
  /** What of a watch or Siri would be lost, in words, while it asks. */
  const [lost, setLost] = useState<string | null>(null);

  const signOutNow = async () => {
    await end();
    setLost(null);
  };
  async function onPress() {
    const text = inWords(await look());
    if (text === null) return signOutNow();
    setLost(text);
  }

  return (
    <>
      <Button
        look={looksLike}
        busy={busy}
        busyLabel={t("en", "phone.signingOut")}
        label={t("en", "action.signOut")}
        onPress={() => void onPress()}
        {...(looksLike === "quiet" && { style: { alignSelf: "center" as const } })}
      />
      <AskSheet
        isOpen={lost !== null}
        title={t("en", "action.signOut")}
        text={lost ?? undefined}
        yes={t("en", "action.signOut")}
        no={t("en", "action.notNow")}
        busy={busy}
        onYes={() => void signOutNow()}
        onNo={() => setLost(null)}
      />
    </>
  );
}
