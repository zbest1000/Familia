"use client";

import { t } from "@familia/copy";
import { activityOf, oneForEach } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { LoadFailed } from "@/lib/load-failed";
import { useSession } from "@/lib/session";

type AuditItem = Awaited<ReturnType<typeof api.listAudit>>["items"][number];

export default function AuditPage() {
  const { familyEnabled } = useSession();
  const [scope, setScope] = useState<"mine" | "by_me">("mine");
  const [items, setItems] = useState<AuditItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  /** Each request has its own number. Only the last one asked for is shown. */
  const turn = useRef(0);

  useEffect(() => {
    setItems(null);
    setCursor(null);
    void load(undefined, scope);
  }, [scope]);

  async function load(c: string | undefined, s: "mine" | "by_me") {
    const mine = ++turn.current;
    setBusy(true);
    setFailed(false);
    try {
      const res = await api.listAudit({ scope: s, ...(c ? { cursor: c } : {}), limit: 50 });
      if (mine !== turn.current) return;
      setItems((prev) => (prev && c ? [...prev, ...res.items] : res.items));
      setCursor(res.nextCursor);
      setHasMore(Boolean(res.nextCursor));
    } catch {
      if (mine === turn.current) setFailed(true);
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <Heading level={1}>{t("en", "audit.title")}</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          {t("en", "nav.home")}
        </a>
      </div>
      <Text emphasis="secondary" className="mt-2">
        {t("en", familyEnabled ? "audit.introFamily" : "audit.intro")}
      </Text>

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <button
          aria-pressed={scope === "mine"}
          onClick={() => setScope("mine")}
          className={`rounded-md px-3 py-1.5 ${
            scope === "mine"
              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
              : "border border-zinc-300 dark:border-zinc-700"
          }`}
        >
          {t("en", "audit.aboutMe")}
        </button>
        <button
          aria-pressed={scope === "by_me"}
          onClick={() => setScope("by_me")}
          className={`rounded-md px-3 py-1.5 ${
            scope === "by_me"
              ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
              : "border border-zinc-300 dark:border-zinc-700"
          }`}
        >
          {t("en", familyEnabled ? "audit.byMeFamily" : "audit.byMe")}
        </button>
      </div>
      {familyEnabled && scope === "by_me" ? (
        <Text emphasis="secondary" className="mt-3 text-sm">
          {t("en", "audit.byMeNoteFamily")}
        </Text>
      ) : null}

      {!items && failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "audit.loadFailed")}
          onRetry={() => void load(undefined, scope)}
        />
      ) : !items ? (
        <Text emphasis="secondary" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      ) : items.length === 0 ? (
        <Card className="mt-6">
          <Text emphasis="secondary">{t("en", "audit.empty")}</Text>
        </Card>
      ) : (
        <Card className="mt-6">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
              <tr>
                <th className="py-2 pr-3">{t("en", "audit.when")}</th>
                <th className="py-2 [overflow-wrap:anywhere]">{t("en", "audit.what")}</th>
              </tr>
            </thead>
            <tbody>
              {oneForEach(items).map((it) => (
                <tr key={it.eventId} className="border-b border-zinc-100 dark:border-zinc-800">
                  <td className="py-2 pr-3 align-top text-xs text-zinc-500">
                    {new Date(it.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2 align-top [overflow-wrap:anywhere]">
                    {t("en", `activity.${activityOf(it, { familyEnabled })}`)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {failed ? (
            <LoadFailed
              className="mt-3"
              message={t("en", "audit.loadFailed")}
              onRetry={() => void load(cursor ?? undefined, scope)}
            />
          ) : hasMore ? (
            <button
              disabled={busy}
              onClick={() => void load(cursor ?? undefined, scope)}
              className="mt-3 w-full rounded-md border border-zinc-300 px-3 py-2 text-xs disabled:opacity-50 dark:border-zinc-700"
            >
              {t("en", busy ? "state.loading" : "audit.loadMore")}
            </button>
          ) : null}
        </Card>
      )}
    </main>
  );
}
