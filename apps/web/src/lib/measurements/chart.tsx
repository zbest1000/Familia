"use client";

import { t } from "@familia/copy";
import {
  bmiOfReading,
  type Measurement,
  type MeasurementKind,
  numbersOf,
  type TypedHeight,
} from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { heightIn, placesOf, ticksFor } from "@/lib/measurements/scale";
import { dayInWords, plain, valueInWords } from "@/lib/measurements/words";

type Unit = "kg" | "lb";
type Point = { id: string; x: number; y: number; title: string };

/** The least that the chart spans from the bottom to the top. */
const LEAST = { weight: { kg: 10, lb: 20 }, blood_pressure: 40, heart_rate: 20 } as const;
/** With more, the dots would hide the line. */
const MOST_DOTS = 60;

/** One line for each number. They differ in more than the color. */
const LINES = [
  { line: "stroke-ink-900", dash: undefined, isHollow: false },
  { line: "stroke-ink-500", dash: "6 4", isHollow: true },
] as const;

/**
 * All measurements of one kind over time, as a drawing or as a table with the same numbers.
 * `entries` has the newest first. Nothing in it says which values are good.
 */
export function Chart({
  kind,
  entries,
  height,
}: {
  kind: MeasurementKind;
  entries: Measurement[];
  height: TypedHeight | null;
}) {
  const [asTable, setAsTable] = useState(false);
  const [newest] = entries;
  // All in the one that they used last, so that the newest number is as they know it.
  const unit = newest?.reading.kind === "weight" ? newest.reading.typed.unit : "kg";
  return (
    <Card>
      <Heading level={2} className="!text-xl">
        {t("en", "measurements.chart")}
      </Heading>
      {entries.length < 2 ? (
        <Text emphasis="secondary" className="mt-1">
          {t("en", "measurements.chart.tooFew")}
        </Text>
      ) : (
        <>
          <Text emphasis="secondary" className="mt-1 text-sm">
            {t("en", `measurements.chart.unit.${kind}`, { unit })}
          </Text>
          {asTable ? (
            <Table kind={kind} entries={entries} unit={unit} height={height} />
          ) : (
            <Drawing kind={kind} entries={entries} unit={unit} />
          )}
          <button
            type="button"
            onClick={() => setAsTable(!asTable)}
            className={`mt-4 ${SECOND_BUTTON}`}
          >
            {t("en", asTable ? "measurements.chart.showChart" : "measurements.chart.showTable")}
          </button>
        </>
      )}
    </Card>
  );
}

function Drawing({
  kind,
  entries,
  unit,
}: {
  kind: MeasurementKind;
  entries: Measurement[];
  unit: Unit;
}) {
  const { locale } = useDates();
  const inOrder = [...entries].reverse();
  const numbers = inOrder.map(({ reading }) => numbersOf(reading, unit));
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const least = kind === "weight" ? LEAST.weight[unit] : LEAST[kind];
  const ticks = ticksFor(numbers.flat(), least);
  const places = placesOf(inOrder.map(({ measuredOn }) => measuredOn));
  const lines = LINES.slice(0, numbers[0]?.length ?? 1).map((look, line) => ({
    ...look,
    points: inOrder.map(
      ({ id, reading, measuredOn }, i): Point => ({
        id,
        x: places[i] ?? 0,
        y: heightIn(ticks, numbers[i]?.[line] ?? 0),
        title: `${dayInWords(locale, measuredOn)}: ${valueInWords(reading)}`,
      }),
    ),
  }));
  const [from = "", to = ""] = [inOrder[0], inOrder.at(-1)].map((one) =>
    one ? dayInWords(locale, one.measuredOn) : "",
  );
  const label = t("en", `measurements.chart.said.${kind}`, {
    ...{ unit, from, to, count: entries.length },
  });
  return (
    <figure className="mt-4">
      {kind === "blood_pressure" ? <Legend /> : null}
      {/* The numbers are beside the drawing and not in it, so they grow with the text size. */}
      <div className="flex gap-2 py-2">
        <div
          aria-hidden="true"
          className="-my-2 flex flex-col justify-between text-right text-xs leading-4 text-ink-600"
        >
          {ticks.map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
        <svg
          role="img"
          aria-label={label}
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
              d={`M0 ${heightIn(ticks, tick)}H100`}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              className="stroke-ink-200"
            />
          ))}
          {lines.map((line) => (
            <Line key={line.line} {...line} />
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

function Line({
  points,
  line,
  dash,
  isHollow,
}: {
  points: Point[];
  line: string;
  dash: string | undefined;
  isHollow: boolean;
}) {
  // A line of no length with round ends is a dot, which stays round however wide the page is.
  const dot = ({ x, y }: Point) => `M${x} ${y}h0.001`;
  const dots = points.length > MOST_DOTS ? [] : points;
  const shared = { vectorEffect: "non-scaling-stroke" } as const;
  return (
    <>
      <path
        {...shared}
        d={points.map(({ x, y }, i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join("")}
        strokeWidth={2}
        strokeDasharray={dash}
        className={line}
      />
      {dots.map((point) => (
        <g key={point.id}>
          <path {...shared} d={dot(point)} strokeWidth={13} className="stroke-white" />
          <path {...shared} d={dot(point)} strokeWidth={9} className={line} />
          {isHollow ? (
            <path {...shared} d={dot(point)} strokeWidth={4} className="stroke-white" />
          ) : null}
        </g>
      ))}
      {/* Wide enough to be found with a mouse, which then shows the day and the value. */}
      {points.map((point) => (
        <path
          key={point.id}
          {...shared}
          d={dot(point)}
          strokeWidth={24}
          stroke="transparent"
          pointerEvents="stroke"
        >
          <title>{point.title}</title>
        </path>
      ))}
    </>
  );
}

function Legend() {
  const names = ["measurements.legend.systolic", "measurements.legend.diastolic"] as const;
  return (
    <ul className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
      {LINES.map(({ line, dash, isHollow }, i) => (
        <li key={line} className="flex items-center gap-2">
          <svg aria-hidden="true" viewBox="0 0 32 12" className="h-[12px] w-[32px] shrink-0">
            <path d="M1 6H31" strokeWidth={2} strokeDasharray={dash} className={line} />
            <circle
              cx={16}
              cy={6}
              r={3.5}
              strokeWidth={2}
              className={`${line} ${isHollow ? "fill-white" : "fill-ink-900"}`}
            />
          </svg>
          {t("en", names[i] ?? names[0])}
        </li>
      ))}
    </ul>
  );
}

function Table({
  kind,
  entries,
  unit,
  height,
}: {
  kind: MeasurementKind;
  entries: Measurement[];
  unit: Unit;
  height: TypedHeight | null;
}) {
  const { locale } = useDates();
  const withBmi = kind === "weight" && height !== null;
  const heads = {
    weight: [t("en", "measurements.table.weight", { unit })],
    blood_pressure: [
      t("en", "measurements.table.systolic"),
      t("en", "measurements.table.diastolic"),
    ],
    heart_rate: [t("en", "measurements.table.heart_rate")],
    // eslint-disable-next-line security/detect-object-injection -- one of three names
  }[kind];
  const cell = "py-2 pr-4 text-left align-top last:pr-0";
  const name = t("en", `measurements.kind.${kind}`);
  return (
    // In large text on a phone it is wider than the page. Then it scrolls, also by keyboard.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- for that
    <div role="region" aria-label={name} tabIndex={0} className="mt-4 overflow-x-auto">
      <table className="w-full border-collapse">
        <caption className="sr-only">{name}</caption>
        <thead>
          <tr className="border-b border-ink-300 text-sm text-ink-600">
            {[
              t("en", "measurements.table.date"),
              ...heads,
              ...(withBmi ? [t("en", "measurements.table.bmi")] : []),
            ].map((head) => (
              <th key={head} scope="col" className={`${cell} font-medium`}>
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-200">
          {entries.map(({ id, reading, measuredOn }) => (
            <tr key={id}>
              <th scope="row" className={`${cell} font-normal`}>
                {dayInWords(locale, measuredOn)}
              </th>
              {numbersOf(reading, unit).map((number, i) => (
                <td key={heads[i]} className={`${cell} tabular-nums`}>
                  {plain(number)}
                </td>
              ))}
              {withBmi ? (
                <td className={`${cell} tabular-nums`}>{bmiOfReading(reading, height)}</td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
