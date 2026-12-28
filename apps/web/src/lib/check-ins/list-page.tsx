"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { beginOf, dayOf, onePage } from "@/lib/check-ins/answers";
import { InShort } from "@/lib/check-ins/in-short";
import { Summary } from "@/lib/check-ins/summary";
import { useDates } from "@/lib/dates";
import { LoadFailed } from "@/lib/load-failed";
import { GO_ON, Icon } from "@/lib/record-looks";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

import type { CheckIn } from "@familia/domain";

const AT_ONCE = 50;

/** All check-ins by day, and what they say about a period. */
export function CheckInsPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "journal.title")}</Heading>
      <Text emphasis="secondary" className="mt-1">
        {t("en", "journal.intro")}
      </Text>
      <Link href="/checkin" className={`mt-4 ${MAIN_LINK}`}>
        {t("en", "journal.new")}
      </Link>
      <Everything />
    </main>
  );
}

function Everything() {
  const [all, setAll] = useState<CheckIn[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const found = await api.listCheckIns(AT_ONCE);
      setAll(found);
      setHasMore(found.length === AT_ONCE);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function onOlder(last: CheckIn) {
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    try {
      // With the last one again, because another can be of the same moment.
      const found = await api.listCheckIns(AT_ONCE, { until: last.scoredAt });
      setAll((before) => {
        const known = new Set(before?.map(({ id }) => id));
        return [...(before ?? []), ...found.filter(({ id }) => !known.has(id))];
      });
      setHasMore(found.length === AT_ONCE);
    } catch (err) {
      setError(whyNotSaved(err, t("en", "journal.loadFailed")));
    } finally {
      setBusy(false);
      refocus(opener);
    }
  }

  if (failed) {
    return (
      <LoadFailed
        className="mt-6"
        message={t("en", "journal.loadFailed")}
        onRetry={() => void load()}
      />
    );
  }
  if (!all) {
    return (
      <Text emphasis="secondary" className="mt-6">
        {t("en", "state.loading")}
      </Text>
    );
  }
  const last = all.at(-1);
  if (!last) {
    return (
      <Text emphasis="secondary" className="mt-6">
        {t("en", "journal.none")}
      </Text>
    );
  }
  return (
    <div ref={area}>
      <Summary />
      <Heading level={2} data-focus tabIndex={-1} className="mt-8 outline-none">
        {t("en", "journal.byDay")}
      </Heading>
      <Days checkIns={all} />
      <Said failed>{error}</Said>
      {hasMore ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void onOlder(last)}
          className={`mt-4 ${SECOND_BUTTON}`}
        >
          {t("en", busy ? "state.loading" : "journal.older")}
        </button>
      ) : null}
    </div>
  );
}

function Days({ checkIns }: { checkIns: CheckIn[] }) {
  const { locale, day } = useDates();
  const time = useMemo(() => new Intl.DateTimeFormat(locale, { timeStyle: "short" }), [locale]);
  const byDay = new Map<string, CheckIn[]>();
  for (const one of checkIns) {
    const key = dayOf(one.scoredAt);
    byDay.set(key, [...(byDay.get(key) ?? []), one]);
  }
  return [...byDay].map(([key, some]) => (
    <section key={key} aria-labelledby={`day-${key}`} className="mt-4">
      <Heading level={3} id={`day-${key}`} className="!text-lg">
        {day(beginOf(key).toISOString())}
      </Heading>
      <Card className="mt-2 overflow-hidden !p-0">
        <ul className="divide-y divide-ink-200">
          {some.map((one) => (
            <li key={one.id}>
              <Link
                href={onePage(one.id)}
                className="flex min-h-11 items-center justify-between gap-3 px-4 py-3 -outline-offset-4 hover:bg-ink-50"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="block font-medium">{time.format(new Date(one.scoredAt))}</span>
                  <InShort saved={one} />
                </span>
                <Icon lines={GO_ON} className="text-ink-400" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  ));
}
