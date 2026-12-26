"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useState, type ReactNode, type Ref } from "react";

import { api } from "@/lib/api";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyFailed } from "@/lib/why-failed";

type InboxItem = {
  alertId: string;
  type: string;
  topic: string;
  sentAt: string | null;
  renderedMessage: string;
  state: string;
};

export default function InboxPage() {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  useEffect(() => void load(), []);

  async function load() {
    setFailed(false);
    try {
      setItems((await api.listAlertInbox()) as InboxItem[]);
    } catch {
      setFailed(true);
    }
  }

  async function onRead(id: string) {
    setError(null);
    setSaid(null);
    try {
      await api.acknowledgeAlert(id);
    } catch (err) {
      setError(whyFailed(err, t("en", "inbox.markReadFailed")));
      return;
    }
    setSaid(t("en", "inbox.markedRead"));
    refocus();
    await load();
  }

  if (failed) {
    return (
      <Page>
        <LoadFailed
          className="mt-6"
          message={t("en", "inbox.loadFailed")}
          onRetry={() => void load()}
        />
      </Page>
    );
  }
  if (!items) {
    return (
      <Page>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      </Page>
    );
  }

  return (
    <Page ref={area}>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "inbox.intro")}
      </Text>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-4 text-sm">
          {error}
        </Text>
      ) : null}
      <Said>{said}</Said>

      {items.length === 0 ? (
        <Card className="mt-6">
          <Heading level={3}>{t("en", "inbox.empty")}</Heading>
          <Text emphasis="secondary" className="mt-1">
            {t("en", "inbox.emptyIntro")}
          </Text>
          <a href="/family" className="mt-3 inline-block text-sm underline">
            {t("en", "home.openFamily")}
          </a>
        </Card>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((it) => (
            <li key={it.alertId}>
              <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <Text emphasis="secondary" className="text-xs">
                    {t(
                      "en",
                      it.type === "emergency" ? "inbox.kind.emergency" : "inbox.kind.update",
                    )}
                  </Text>
                  <Text emphasis="tertiary" className="text-xs">
                    {it.sentAt ? new Date(it.sentAt).toLocaleString() : ""}
                  </Text>
                </div>
                <Text className="mt-1 break-words">
                  <strong>{it.topic}</strong>
                </Text>
                <Text className="mt-1 break-words">{it.renderedMessage}</Text>
                {it.state !== "acknowledged" ? (
                  <button
                    onClick={() => void onRead(it.alertId)}
                    className="mt-3 rounded-md border border-zinc-300 px-3 py-2 text-sm"
                  >
                    {t("en", "inbox.markRead")}
                  </button>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

function Page({ ref, children }: { ref?: Ref<HTMLElement>; children: ReactNode }) {
  return (
    <main ref={ref} className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <Heading level={1}>{t("en", "nav.inbox")}</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          {t("en", "nav.home")}
        </a>
      </div>
      {children}
    </main>
  );
}
