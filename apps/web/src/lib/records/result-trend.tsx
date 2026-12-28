"use client";

// How one laboratory test went over time. Nothing here says which values are good: there is one
// color, and the lab's range is only in the table, as the report has it.

import { t } from "@familia/copy";
import { isSensitive, type LabResult, labScaleOf, type LabTrend, trendOf } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { LoadFailed } from "@/lib/load-failed";
import { dateInWords } from "@/lib/records/dates";
import { testValue } from "@/lib/records/show";

import type { Listed } from "@familia/sdk";

type Result = Listed<LabResult>;
type Trend = LabTrend<Result>;

/** Above the list: what these pages do and don't say. */
export function ResultsAbout() {
  return (
    <Text emphasis="secondary" className="mt-4">
      {t("en", "results.about")} {t("en", "results.typedIn")} {t("en", "results.notInPacket")}
    </Text>
  );
}

/** On the page of one result. Nothing, if there is no other to compare it with. */
export function ResultTrend({ id }: { id: string }) {
  const [all, setAll] = useState<Result[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setAll(await api.listLabResults());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  if (failed) {
    return (
      <LoadFailed
        className="mt-6"
        message={t("en", "trend.loadFailed")}
        onRetry={() => void load()}
      />
    );
  }
  const opened = all?.find((one) => one.id === id);
  const trend = opened && trendOf(opened, all ?? []);
  if (!opened || !trend) return null;
  // Whether or not one of them is of this test, which would say what it is about.
  const areSomeHidden = !isSensitive(opened) && (all ?? []).some(isSensitive);
  return <TrendCard trend={trend} areSomeHidden={areSomeHidden} />;
}

function TrendCard({ trend, areSomeHidden }: { trend: Trend; areSomeHidden: boolean }) {
  const [asTable, setAsTable] = useState(false);
  const { unit, points, results } = trend;
  return (
    <Card className="mt-6">
      <Heading level={2} className="!text-xl">
        {t("en", "trend.title")}
      </Heading>
      <Text emphasis="secondary" className="mt-1 text-sm">
        {t("en", "trend.about")}
      </Text>
      {asTable ? (
        <Table results={results} />
      ) : (
        <>
          <Text className="mt-3 text-sm [overflow-wrap:anywhere]">
            {unit ? t("en", "trend.unit", { unit }) : t("en", "trend.noUnit")}
          </Text>
          <Drawing trend={trend} />
        </>
      )}
      {!asTable && points.length < results.length ? (
        <Text emphasis="secondary" className="mt-3 text-sm">
          {t("en", "trend.notDrawn")}
        </Text>
      ) : null}
      {areSomeHidden ? (
        <Text emphasis="secondary" className="mt-3 text-sm">
          {t("en", "trend.hidden")}
        </Text>
      ) : null}
      <button
        type="button"
        onClick={() => setAsTable(!asTable)}
        className={`mt-4 ${SECOND_BUTTON}`}
      >
        {t("en", asTable ? "trend.showChart" : "trend.showTable")}
      </button>
    </Card>
  );
}

/** With more, the dots would hide the line. */
const MOST_DOTS = 60;
const timeOf = (day: string) => Date.parse(`${day}T00:00:00.000Z`);

function Drawing({ trend: { points, results } }: { trend: Trend }) {
  const { locale } = useDates();
  const { ticks, digits } = labScaleOf(points.map(({ number }) => number));
  const [low, high] = [ticks[0] ?? 0, ticks.at(-1) ?? 1];
  // From the top, because that is how a drawing counts.
  const heightOf = (number: number) => 100 - ((number - low) / (high - low)) * 100;
  const inWords = (day: string) => dateInWords(locale, { value: day, precision: "day" });

  const [start, end] = [points[0]?.day ?? "", points.at(-1)?.day ?? ""];
  const length = timeOf(end) - timeOf(start);
  const valueOf = new Map(results.map((one) => [one.id, testValue(one)]));
  const places = points.map(({ id, day, number }) => ({
    id,
    // In the middle if all are of one day.
    x: length === 0 ? 50 : ((timeOf(day) - timeOf(start)) / length) * 100,
    y: heightOf(number),
    title: `${inWords(day)}: ${valueOf.get(id) ?? number}`,
  }));
  const [from, to] = [inWords(start), inWords(end)];
  const format = new Intl.NumberFormat(locale, {
    minimumFractionDigits: Math.min(digits, 20),
    maximumFractionDigits: Math.min(digits, 20),
  });

  // A line of no length with round ends is a dot, which stays round however wide the page is.
  const dot = ({ x, y }: { x: number; y: number }) => `M${x} ${y}h0.001`;
  const shared = { vectorEffect: "non-scaling-stroke" } as const;
  return (
    <figure className="mt-4">
      {/* The numbers are beside the drawing and not in it, so they grow with the text size. */}
      <div className="flex gap-3 py-2 pr-2">
        <div
          aria-hidden="true"
          className="-my-2 flex flex-col justify-between text-right text-xs leading-4 text-ink-600"
        >
          {[...ticks].reverse().map((tick) => (
            <span key={tick}>{format.format(tick)}</span>
          ))}
        </div>
        <svg
          role="img"
          aria-label={t("en", "trend.said", { count: points.length, from, to })}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-[14rem] min-w-0 flex-1 overflow-visible"
        >
          {ticks.map((tick) => (
            <path
              key={tick}
              {...shared}
              d={`M0 ${heightOf(tick)}H100`}
              strokeWidth={1}
              className="stroke-ink-200"
            />
          ))}
          <path
            {...shared}
            d={places.map(({ x, y }, i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join("")}
            strokeWidth={2}
            className="stroke-ink-900"
          />
          {places.length > MOST_DOTS
            ? null
            : places.map((place) => (
                <g key={place.id}>
                  <path {...shared} d={dot(place)} strokeWidth={13} className="stroke-white" />
                  <path {...shared} d={dot(place)} strokeWidth={9} className="stroke-ink-900" />
                </g>
              ))}
          {/* Wide enough to be found with a mouse, which then shows the day and the value. */}
          {places.map((place) => (
            <path
              key={place.id}
              {...shared}
              d={dot(place)}
              strokeWidth={24}
              stroke="transparent"
              pointerEvents="stroke"
            >
              <title>{place.title}</title>
            </path>
          ))}
        </svg>
      </div>
      <div
        aria-hidden="true"
        className="mt-1 flex flex-wrap justify-between gap-x-4 text-xs text-ink-600"
      >
        <span>{from}</span>
        {from === to ? null : <span>{to}</span>}
      </div>
    </figure>
  );
}

/** All results of the test as the reports say them, also those that can't be drawn. */
function Table({ results }: { results: Result[] }) {
  const { locale } = useDates();
  const name = t("en", "trend.table");
  const cell = "py-2 pr-4 text-left align-top last:pr-0";
  const heads = ["trend.date", "field.testValue", "field.testRange", "field.testFlag"] as const;
  return (
    // In large text on a phone it is wider than the page. Then it scrolls, also by keyboard.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- for that
    <div role="region" aria-label={name} tabIndex={0} className="mt-4 overflow-x-auto">
      <table className="w-full border-collapse">
        <caption className="sr-only">{name}</caption>
        <thead>
          <tr className="border-b border-ink-300 text-sm text-ink-600">
            {heads.map((head) => (
              <th key={head} scope="col" className={`${cell} font-medium`}>
                {t("en", head)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-200">
          {results.map((one) => (
            <tr key={one.id}>
              <th scope="row" className={`${cell} font-normal`}>
                {one.takenOn ? dateInWords(locale, one.takenOn) : t("en", "trend.noDate")}
              </th>
              <td className={cell}>{testValue(one) ?? t("en", "trend.noValue")}</td>
              <td className={cell}>{one.referenceRange ?? ""}</td>
              <td className={cell}>{one.flag ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
