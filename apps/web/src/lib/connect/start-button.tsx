"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { useRef, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { whyFailed } from "@/lib/why-failed";

/** Leaves for the page of that system, where the person signs in. */
export function StartButton({
  system,
  name,
  isAgain = false,
}: {
  system: string;
  name: string;
  isAgain?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  async function onClick() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const { url } = await api.startConnection(system);
      window.location.assign(url);
      // It stays busy until the other page is there.
    } catch (err) {
      setError(whyFailed(err, t("en", "connect.startFailed")));
      setBusy(false);
      running.current = false;
    }
  }

  return (
    <div className="mt-3">
      {/* Not disabled, so that it keeps the focus. */}
      <button
        type="button"
        aria-disabled={busy}
        aria-label={isAgain ? undefined : t("en", "connect.startLabel", { name })}
        onClick={() => void onClick()}
        className={SECOND_BUTTON}
      >
        {t("en", isAgain ? "connect.startAgain" : "connect.start")}
      </button>
      <Text role="status" className={busy ? "mt-2 text-sm" : "sr-only"}>
        {busy ? t("en", "connect.starting") : ""}
      </Text>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-2 text-sm">
          {error}
        </Text>
      ) : null}
    </div>
  );
}
