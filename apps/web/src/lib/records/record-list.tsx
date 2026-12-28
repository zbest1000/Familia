"use client";

import { t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";

import { MAIN_LINK } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { CALLS } from "@/lib/records/calls";
import {
  label,
  newPage,
  partOf,
  type RecordKind,
  recordPage,
  type SavedRecord,
} from "@/lib/records/kinds";
import { Marks } from "@/lib/records/marks";
import { ResultsAbout } from "@/lib/records/result-trend";
import { nameOf, summaryOf } from "@/lib/records/show";

/** The records of one kind: the current ones, and below them the others. */
export function RecordList({ kind }: { kind: RecordKind }) {
  const [records, setRecords] = useState<SavedRecord[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      // eslint-disable-next-line security/detect-object-injection -- one of five names
      setRecords(await CALLS[kind].list());
    } catch {
      setFailed(true);
    }
  }, [kind]);
  useEffect(() => void load(), [load]);

  const part = (name: "current" | "unsure" | "past") =>
    records?.filter((record) => partOf(kind, record) === name) ?? [];
  const [current, unsure, past] = [part("current"), part("unsure"), part("past")];

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <KindHead kind={kind}>
        <Heading level={1}>{t("en", label(kind, "title"))}</Heading>
        <Link href={newPage(kind)} className={`mt-4 ${MAIN_LINK}`}>
          {t("en", label(kind, "add"))}
        </Link>
      </KindHead>
      {kind === "results" ? <ResultsAbout /> : null}

      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "records.loadFailed")}
          onRetry={() => void load()}
        />
      ) : !records ? (
        <Text emphasis="secondary" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      ) : records.length === 0 ? (
        <Text emphasis="secondary" className="mt-6">
          {t("en", label(kind, "none"))}
        </Text>
      ) : (
        <>
          {records.some(isSensitive) ? (
            <Text emphasis="secondary" className="mt-4 text-sm">
              {t("en", "records.sensitiveHint")}
            </Text>
          ) : null}
          <Group kind={kind} title={t("en", label(kind, "current"))} records={current}>
            {t("en", label(kind, "noCurrent"))}
          </Group>
          {unsure.length > 0 ? (
            <Group
              kind={kind}
              title={t("en", kind === "visits" ? "visits.unsure" : "vaccines.unsure")}
              records={unsure}
            />
          ) : null}
          {past.length > 0 ? (
            <Group kind={kind} title={t("en", label(kind, "past"))} records={past} />
          ) : null}
        </>
      )}
    </main>
  );
}

function Group({
  kind,
  title,
  records,
  children,
}: {
  kind: RecordKind;
  title: string;
  records: SavedRecord[];
  /** What to say if there are none. */
  children?: string;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-6">
      <Heading level={2} id={id} className="!text-xl">
        {title}
      </Heading>
      {records.length === 0 ? (
        <Text emphasis="secondary" className="mt-2">
          {children ?? ""}
        </Text>
      ) : (
        <Card className="mt-2 !p-0">
          <ul className="divide-y divide-ink-200">
            {records.map((record) => (
              <li key={record.id}>
                <RecordItem kind={kind} record={record} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

/**
 * Of a sensitive one, nothing that it says is here, nor anywhere else in the page: only what
 * kind it is, and the day it was added, so that several can be told apart.
 */
export function RecordItem({ kind, record }: { kind: RecordKind; record: SavedRecord }) {
  const { locale, day } = useDates();
  const hidden = isSensitive(record);
  const summary = hidden
    ? [t("en", "records.addedOn", { date: day(record.createdAt) })]
    : summaryOf(kind, record, locale);
  return (
    <Link
      href={recordPage(kind, record.id)}
      className="flex min-h-11 flex-col px-4 py-3 hover:bg-ink-50"
    >
      <span className="font-semibold underline [overflow-wrap:anywhere]">
        {hidden ? t("en", label(kind, "sensitive")) : nameOf(kind, record)}
      </span>
      {summary.length > 0 ? (
        <span className="text-sm [overflow-wrap:anywhere]">{summary.join(" · ")}</span>
      ) : null}
      {hidden ? null : (
        <span className="text-sm">
          <Marks kind={kind} record={record} />
        </span>
      )}
    </Link>
  );
}
