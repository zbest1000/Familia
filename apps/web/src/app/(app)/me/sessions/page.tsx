"use client";

import { t } from "@familia/copy";
import { isNotFound, type SessionSummary } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { useDates } from "@/lib/dates";
import { hasCopyToLeave, LeaveCopy } from "@/lib/emergency/leave-copy";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSession } from "@/lib/session";
import { whyFailed } from "@/lib/why-failed";

function deviceLabel({ kind, browser, system }: SessionSummary): string {
  const what = kind === "app" ? t("en", "sessions.app") : (browser ?? t("en", "sessions.browser"));
  return system ? t("en", "sessions.deviceOn", { what, system }) : what;
}

export default function SessionsPage() {
  const { signOut } = useSession();
  // Two devices of the same kind can have signed in within a minute.
  const { second } = useDates();
  const timesOf = (s: SessionSummary) =>
    t("en", "sessions.times", {
      lastUsed: second(s.lastSeenAt),
      signedIn: second(s.signedInAt),
    });
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Whether to leave the copy of the emergency card, before this device is signed out. */
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const { area, refocus } = useRefocus<HTMLElement>();

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setSessions(await api.listSessions());
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => void load(), [load]);

  function onPress(session: SessionSummary) {
    if (!session.current || !hasCopyToLeave()) return void onSignOut(session);
    setMessage(null);
    setAsking(true);
    refocus();
  }

  async function onSignOut(session: SessionSummary) {
    setBusy(true);
    setMessage(null);
    if (session.current) {
      if (!(await signOut())) setMessage(t("en", "auth.signOutFailed"));
    } else {
      try {
        await api.revokeSession(session.id);
        setMessage(t("en", "sessions.signedOut", { device: deviceLabel(session) }));
        await load();
      } catch (err) {
        // It ended by itself, or the phone has renewed it under a new ID.
        const gone = isNotFound(err);
        setMessage(
          gone ? t("en", "sessions.changed") : whyFailed(err, t("en", "sessions.signOutFailed")),
        );
        if (gone) await load();
      }
    }
    setBusy(false);
    setAsking(false);
    refocus();
  }

  return (
    <main ref={area} className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "sessions.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "sessions.intro")}
      </Text>

      <Said>{message}</Said>

      {failed ? (
        <LoadFailed
          className="mt-4"
          message={t("en", "sessions.loadFailed")}
          onRetry={() => void load()}
        />
      ) : sessions ? (
        <ul className="mt-4 space-y-3">
          {sessions.map((s) => (
            <li key={s.id}>
              <Card className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-40 break-words">
                  <Text>
                    <strong>{deviceLabel(s)}</strong>
                    {s.current ? (
                      <span className="ml-2 inline-block whitespace-nowrap rounded-full border border-ink-300 px-2 py-0.5 text-xs">
                        {t("en", "sessions.current")}
                      </span>
                    ) : null}
                  </Text>
                  <Text emphasis="secondary" className="text-xs">
                    {timesOf(s)}
                  </Text>
                </div>
                {s.current && asking ? (
                  <LeaveCopy busy={busy} onSignOut={() => void onSignOut(s)} />
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => onPress(s)}
                    aria-label={t(
                      "en",
                      s.current ? "sessions.signOutThis" : "sessions.signOutDevice",
                      {
                        device: deviceLabel(s),
                        times: timesOf(s),
                      },
                    )}
                    className="min-h-11 shrink-0 rounded-md border border-ink-300 px-3 py-1.5 text-sm disabled:opacity-50"
                  >
                    {t("en", "action.signOut")}
                  </button>
                )}
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
      <Text emphasis="secondary" className="mt-6">
        {t("en", "sessions.widgets")}
      </Text>
    </main>
  );
}
