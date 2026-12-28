"use client";

import { t } from "@familia/copy";
import { isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useCallback, useEffect, useState } from "react";

import { apiSignedOut } from "@/lib/api";
import { CallNumber } from "@/lib/emergency/call-number";
import { CardView } from "@/lib/emergency/card-view";
import { LoadFailed } from "@/lib/load-failed";

import type { EmergencyView } from "@familia/domain";

/** As the API makes them: 32 random bytes. */
const WELL_FORMED = /^[A-Za-z0-9_-]{43}$/;

type State = { is: "loading" | "gone" | "failed" } | { is: "open"; card: EmergencyView };

/**
 * Someone's emergency card, for whoever scans its code. Nobody signs in here, and a session in
 * this browser is not sent along. The token stays behind the "#", which browsers send to
 * nobody: it is only in the body of the request for the card. It stays in the address too,
 * because a phone loads the page again when someone comes back to it.
 */
export default function OpenedCardPage() {
  const [state, setState] = useState<State>({ is: "loading" });

  const load = useCallback(async () => {
    const token = window.location.hash.slice(1);
    if (!WELL_FORMED.test(token)) return setState({ is: "gone" });
    setState({ is: "loading" });
    let next: State;
    try {
      next = { is: "open", card: (await apiSignedOut.openEmergencyCard(token)).card };
    } catch (err) {
      next = { is: isNotFound(err) ? "gone" : "failed" };
    }
    // Another code was opened in this tab meanwhile.
    if (window.location.hash.slice(1) === token) setState(next);
  }, []);

  useEffect(() => {
    const again = () => void load();
    again();
    window.addEventListener("hashchange", again);
    return () => window.removeEventListener("hashchange", again);
  }, [load]);

  const country = state.is === "open" ? state.card.country : null;
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-8">
      <Heading level={1}>{t("en", "emergency.card.title")}</Heading>
      <div role="status" className="flex flex-col gap-4">
        {state.is === "loading" ? <Text>{t("en", "state.loading")}</Text> : null}
        {state.is === "gone" ? (
          <Card>
            <Heading level={2} className="!text-xl">
              {t("en", "emergency.open.gone")}
            </Heading>
            <Text className="mt-2">{t("en", "emergency.open.goneWhy")}</Text>
          </Card>
        ) : null}
      </div>
      {state.is === "failed" ? (
        <LoadFailed message={t("en", "emergency.open.failed")} onRetry={() => void load()} />
      ) : null}
      {state.is === "open" ? <CardView card={state.card} /> : null}
      {/* Also without a card: whoever scanned the code needs help now. */}
      {state.is === "loading" ? null : <CallNumber key={country} country={country} />}
    </main>
  );
}
