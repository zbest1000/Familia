"use client";

import { t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { checkPage, CONNECT_PAGE } from "@/lib/connect/pages";
import { LoadFailed } from "@/lib/load-failed";
import { GO_ON, Icon, KindIcon } from "@/lib/record-looks";
import { label } from "@/lib/records/kinds";
import { nameOf } from "@/lib/records/show";

import type { RecordToCheck } from "@familia/sdk";

type Waiting = Awaited<ReturnType<typeof api.listRecordsToCheck>>;

/** What came from other systems and waits for a yes. There is no yes to all of it at once. */
export function CheckList() {
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setWaiting(await api.listRecordsToCheck());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "connect.check.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "connect.check.intro")}
      </Text>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "connect.loadFailed")}
          onRetry={() => void load()}
        />
      ) : !waiting ? (
        <Text emphasis="secondary" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      ) : waiting.items.length === 0 ? (
        <Text className="mt-6">{t("en", "connect.check.none")}</Text>
      ) : (
        <Card className="mt-6 !p-0">
          <ul className="divide-y divide-ink-200">
            {waiting.items.map((item) => (
              <li key={item.record.id}>
                <Item item={item} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      {waiting && waiting.total > waiting.items.length ? (
        <Text emphasis="secondary" className="mt-3">
          {t("en", "connect.check.more")}
        </Text>
      ) : null}
      <Link href={CONNECT_PAGE} className="mt-6 inline-flex min-h-11 items-center underline">
        {t("en", "connect.return.back")}
      </Link>
    </main>
  );
}

/** Of a sensitive one, only what kind it is, as in every list. */
function Item({ item: { kind, record, system, hasDoubts } }: { item: RecordToCheck }) {
  const about = [
    ...(system ? [t("en", "connect.check.from", { name: system })] : []),
    ...(hasDoubts ? [t("en", "connect.check.needsLook")] : []),
  ];
  return (
    <Link
      href={checkPage(kind, record.id)}
      className="flex min-h-11 items-center gap-4 px-4 py-3 -outline-offset-4 hover:bg-ink-50"
    >
      <KindIcon kind={kind} />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-medium [overflow-wrap:anywhere]">
          {isSensitive(record) ? t("en", label(kind, "sensitive")) : nameOf(kind, record)}
        </span>
        {about.length > 0 ? (
          <span className="block text-sm text-ink-600 [overflow-wrap:anywhere]">
            {about.join(" · ")}
          </span>
        ) : null}
      </span>
      <Icon lines={GO_ON} className="text-ink-400" />
    </Link>
  );
}
