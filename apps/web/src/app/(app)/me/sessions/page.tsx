"use client";

import { t } from "@familia/copy";
import { isNotFound, type SessionSummary } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { LoadFailed } from "@/lib/load-failed";
import { useSession } from "@/lib/session";

function deviceLabel({ kind, browser, system }: SessionSummary): string {
  const what = kind === "app" ? t("en", "sessions.app") : (browser ?? t("en", "sessions.browser"));
  return system ? t("en", "sessions.deviceOn", { what, system }) : what;
}

export default function SessionsPage() {
  const { signOut } = useSession();
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setSessions(await api.listSessions());
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => void load(), [load]);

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
        setMessage(t("en", gone ? "sessions.changed" : "sessions.signOutFailed"));
        if (gone) await load();
      }
    }
    setBusy(false);
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-baseline justify-between">
        <Heading level={1}>{t("en", "sessions.title")}</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          Home
        </a>
      </div>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "sessions.intro")}
      </Text>

      <Text role="status" emphasis="secondary" className="mt-4 text-sm">
        {message}
      </Text>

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
              <Card className="flex items-center justify-between gap-4">
                <div>
                  <Text>
                    <strong>{deviceLabel(s)}</strong>
                    {s.current ? (
                      <span className="ml-2 inline-block whitespace-nowrap rounded-full border border-zinc-300 px-2 py-0.5 text-xs dark:border-zinc-700">
                        {t("en", "sessions.current")}
                      </span>
                    ) : null}
                  </Text>
                  <Text emphasis="secondary" className="text-xs">
                    {t("en", "sessions.times", {
                      lastUsed: new Date(s.lastSeenAt).toLocaleString(),
                      signedIn: new Date(s.signedInAt).toLocaleString(),
                    })}
                  </Text>
                </div>
                <button
                  disabled={busy}
                  onClick={() => void onSignOut(s)}
                  aria-label={t("en", "sessions.signOutDevice", { device: deviceLabel(s) })}
                  className="shrink-0 rounded-md border border-zinc-300 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-zinc-700"
                >
                  {t("en", "action.signOut")}
                </button>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
