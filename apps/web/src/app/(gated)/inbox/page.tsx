"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { LoadFailed } from "@/lib/load-failed";

type InboxItem = {
  alertId: string;
  type: string;
  topic: string;
  disclosureMode: string;
  sentAt: string | null;
  renderedMessage: string;
  state: string;
  openedAt: string | null;
  acknowledgedAt: string | null;
};

export default function InboxPage() {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setFailed(false);
    try {
      const data = (await api.listAlertInbox()) as InboxItem[];
      setItems(data);
    } catch {
      setFailed(true);
    }
  }

  async function onAck(id: string) {
    setError(null);
    try {
      await api.acknowledgeAlert(id);
      await load();
    } catch {
      setError("Couldn't mark it as read. Try again.");
    }
  }

  if (failed) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Heading level={1}>Inbox</Heading>
        <LoadFailed
          className="mt-6"
          message={t("en", "inbox.loadFailed")}
          onRetry={() => void load()}
        />
      </main>
    );
  }
  if (!items) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Heading level={1}>Inbox</Heading>
        <Text emphasis="secondary" className="mt-2">
          Loading…
        </Text>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex items-baseline justify-between">
        <Heading level={1}>Inbox</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          Home
        </a>
      </div>
      <Text emphasis="secondary" className="mt-2">
        Family health updates sent to you. Take what&apos;s useful, leave what isn&apos;t.
      </Text>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-4 text-sm">
          {error}
        </Text>
      ) : null}

      {items.length === 0 ? (
        <Card className="mt-6">
          <Text emphasis="secondary">No alerts in your inbox.</Text>
        </Card>
      ) : (
        <div className="mt-6 space-y-3">
          {items.map((it) => (
            <Card key={it.alertId}>
              <div className="flex items-baseline justify-between">
                <Text>
                  <strong className="capitalize">{it.type.replace(/_/g, " ")}</strong>{" "}
                  <span className="text-zinc-500">— {it.topic}</span>
                </Text>
                <Text emphasis="tertiary" className="text-xs">
                  {it.sentAt ? new Date(it.sentAt).toLocaleString() : ""}
                </Text>
              </div>
              <Text className="mt-2">{it.renderedMessage}</Text>
              {it.state !== "acknowledged" ? (
                <button
                  onClick={() => void onAck(it.alertId)}
                  className="mt-3 rounded-md border border-zinc-300 px-3 py-1.5 text-xs dark:border-zinc-700"
                >
                  Mark as read
                </button>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
