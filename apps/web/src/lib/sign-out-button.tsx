"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useRefocus } from "@/lib/refocus";

/** For the pages of an account that can't be used yet, or not any more. */
export function SignOutButton({ signOut }: { signOut: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  async function onSignOut() {
    setBusy(true);
    setFailed(false);
    if (await signOut()) return;
    setFailed(true);
    setBusy(false);
    refocus();
  }

  return (
    <div ref={area}>
      <button
        type="button"
        data-focus
        disabled={busy}
        onClick={() => void onSignOut()}
        className={SECOND_BUTTON}
      >
        {t("en", "action.signOut")}
      </button>
      {failed ? (
        <Text role="alert" emphasis="error" className="mt-2 text-sm">
          {t("en", "auth.signOutFailed")}
        </Text>
      ) : null}
    </div>
  );
}
