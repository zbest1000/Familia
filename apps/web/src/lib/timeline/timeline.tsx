"use client";

import { t } from "@familia/copy";
import { byYearAndMonth, findWords, newestFirst, wordsOf } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { Field, Labelled } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { type Kind, KindIcon } from "@/lib/record-looks";
import { TIMELINE } from "@/lib/timeline/sources";

import type { TimelineItem, TimelineKind } from "@/lib/timeline/source";
import type { Ref } from "react";

/** The rows of each kind, or null if they couldn't be loaded. */
type Loaded = ReadonlyMap<Kind, TimelineItem[] | null>;
type Row = TimelineItem & { foundIn: string[] };

/** How many rows are on the page at first, and how many more each time. */
const SOME = 100;

/**
 * Everything the person has, in one list. It loads the lists of all kinds, and the filter and
 * the search work on them here: what someone looks for never leaves the page, and is not in
 * its address.
 */
export function Timeline() {
  const dates = useDates();
  const [loaded, setLoaded] = useState<Loaded>(new Map());
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(
    async (kinds: TimelineKind[]) => {
      setLoading(true);
      const answers = await Promise.all(
        kinds.map(async (one) => [one.kind, await one.load(dates).catch(() => null)] as const),
      );
      setLoaded((before) => new Map([...before, ...answers]));
      setLoading(false);
    },
    [dates],
  );
  useEffect(() => void load(TIMELINE), [load]);

  const missing = TIMELINE.filter((one) => loaded.get(one.kind) === null);
  const all = useMemo(() => [...loaded.values()].flatMap((items) => items ?? []), [loaded]);
  const ofKind = useMemo(() => all.filter((item) => !kind || item.kind === kind), [all, kind]);
  const words = useMemo(() => wordsOf(search), [search]);
  const rows = useMemo(
    () =>
      newestFirst(
        ofKind.flatMap((item): Row[] => {
          const { name, one, when, more, marks, details } = item;
          const foundIn = findWords(words, [name, one, when ?? "", ...more, ...marks], details);
          return foundIn ? [{ ...item, foundIn }] : [];
        }),
      ),
    [ofKind, words],
  );
  const isFirst = loading && loaded.size === 0;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "timeline.title")}</Heading>
      <Text emphasis="secondary" className="mt-1">
        {t("en", "timeline.intro")}
      </Text>

      {isFirst ? (
        <Text emphasis="secondary" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      ) : (
        <>
          {all.length > 0 ? (
            <div className="mt-6 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-end">
              <Labelled id="timeline-kind" label={t("en", "timeline.show")} problem={null}>
                {(box) => (
                  <select {...box} value={kind} onChange={(e) => setKind(e.target.value)}>
                    <option value="">{t("en", "timeline.everything")}</option>
                    {TIMELINE.map((one) => (
                      <option key={one.kind} value={one.kind}>
                        {t("en", one.title)}
                      </option>
                    ))}
                  </select>
                )}
              </Labelled>
              <Field
                id="timeline-search"
                label={t("en", "timeline.search")}
                hint={t("en", "timeline.search.hint")}
                type="search"
                autoComplete="off"
                // Some browsers send what is typed away to check its spelling.
                spellCheck={false}
                value={search}
                onChange={setSearch}
                problem={null}
              />
            </div>
          ) : null}
          {all.some((item) => item.isHidden) ? (
            <Text emphasis="secondary" className="mt-4 text-sm">
              {t("en", "timeline.sensitiveHint")}
            </Text>
          ) : null}

          {loading ? (
            <Text emphasis="secondary" className="mt-6">
              {t("en", "state.loading")}
            </Text>
          ) : missing.length > 0 ? (
            <LoadFailed
              className="mt-6"
              message={t("en", "timeline.loadFailed", {
                kinds: missing.map((one) => t("en", one.title)).join(", "),
              })}
              onRetry={() => void load(missing)}
            />
          ) : null}

          {/* Always there, so that a screen reader says it when it changes. */}
          <Text role="status" emphasis="secondary" className="mt-4">
            {words.length > 0 && rows.length > 0
              ? rows.length === 1
                ? t("en", "timeline.found.one")
                : t("en", "timeline.found.many", { count: rows.length })
              : words.length > 0 && ofKind.length > 0
                ? t("en", "timeline.notFound")
                : ""}
          </Text>

          {rows.length > 0 ? (
            // Another filter or search starts again with the newest.
            <Rows key={JSON.stringify([kind, words])} rows={rows} />
          ) : ofKind.length > 0 || loading || missing.length > 0 ? null : kind ? (
            <Text emphasis="secondary">{t("en", "timeline.noneOfKind")}</Text>
          ) : (
            <>
              <Text emphasis="secondary">{t("en", "timeline.none")}</Text>
              <Link href="/add" className={`mt-4 ${MAIN_LINK}`}>
                {t("en", "timeline.add")}
              </Link>
            </>
          )}
        </>
      )}
    </main>
  );
}

/** Below the year, and below the month in it. */
function Rows({ rows }: { rows: Row[] }) {
  const { locale } = useDates();
  const [count, setCount] = useState(SOME);
  const firstNew = useRef<HTMLAnchorElement>(null);
  const month = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }),
    [locale],
  );
  // The keyboard goes on with the first of the new ones.
  useEffect(() => {
    if (count > SOME) firstNew.current?.focus();
  }, [count]);
  const newKey = rows.at(count - SOME)?.key;

  return (
    <>
      {byYearAndMonth(rows.slice(0, count)).map(({ year, months }) => (
        <section key={year} aria-labelledby={`year-${year}`} className="mt-6">
          <Heading level={2} id={`year-${year}`}>
            {year || t("en", "timeline.noDate")}
          </Heading>
          {months.map(({ month: number, items }) => (
            <div key={number} className="mt-3">
              {year ? (
                <Heading level={3}>
                  {number
                    ? month.format(Date.UTC(2000, Number(number) - 1))
                    : t("en", "timeline.noMonth")}
                </Heading>
              ) : null}
              <Card className="mt-2 overflow-hidden !p-0">
                <ul className="divide-y divide-ink-200">
                  {items.map((item) => (
                    <li key={item.key}>
                      <Item item={item} link={item.key === newKey ? firstNew : undefined} />
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          ))}
        </section>
      ))}
      {rows.length > count ? (
        <button
          type="button"
          onClick={() => setCount(count + SOME)}
          className={`mt-6 ${SECOND_BUTTON}`}
        >
          {t("en", "timeline.more")}
        </button>
      ) : null}
    </>
  );
}

function Item({ item, link }: { item: Row; link: Ref<HTMLAnchorElement> | undefined }) {
  const { kind, name, one, when, more, marks, foundIn, isHidden, href } = item;
  // The name of a sensitive one says its kind already.
  const about = [...(isHidden ? [] : [one]), ...(when ? [when] : []), ...more];
  return (
    <Link
      ref={link}
      href={href}
      // Or the site would be asked for the pages of just those rows that a search leaves.
      prefetch={false}
      className="flex min-h-11 items-start gap-4 px-4 py-3 -outline-offset-4 hover:bg-ink-50"
    >
      <KindIcon kind={kind} />
      <span className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
        <span className="font-semibold underline">{name}</span>
        <span className="text-sm">{about.join(" · ")}</span>
        {marks.length > 0 ? (
          <span className="text-sm text-ink-600">{marks.join(" · ")}</span>
        ) : null}
        {foundIn.length > 0 ? (
          <span className="text-sm text-ink-600">
            {t("en", "timeline.foundIn", { fields: foundIn.join(", ") })}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
