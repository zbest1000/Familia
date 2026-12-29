import { t } from "@familia/copy";
import { isSensitive, trendOf, type LabResult, type LabTrend } from "@familia/domain";
import { useState } from "react";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { resultInRow, testValue } from "../../lib/me/records";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import { Button, LineChart, LoadFailed, Part, Row, Rows, Text } from "../../ui";

import type { Listed } from "@familia/sdk";

type Result = Listed<LabResult>;

/** How this test went over time. Nothing, if there is no other to compare it with. */
export function Trend({ id }: { id: string }) {
  const { data, failed, reload } = useLoad(() => api.listLabResults(), t("en", "trend.loadFailed"));
  if (failed) return <LoadFailed message={failed} onRetry={() => void reload()} />;
  const opened = data?.find((one) => one.id === id);
  const trend = opened && trendOf(opened, data ?? []);
  if (!opened || !trend) return null;
  // Whether or not one of them is of this test, which would say what it is about.
  const areSomeHidden = !isSensitive(opened) && (data ?? []).some(isSensitive);
  return <OverTime id={id} trend={trend} areSomeHidden={areSomeHidden} />;
}

/**
 * Nothing here says which values are good: the chart has one color, and the lab's range and its mark
 * are only in the table, as the report has them.
 */
function OverTime({
  id,
  trend: { unit, points, results },
  areSomeHidden,
}: {
  id: string;
  trend: LabTrend<Result>;
  areSomeHidden: boolean;
}) {
  const { locale } = useDates();
  const [asTable, setAsTable] = useState(false);
  const numbers = points.map(({ number }) => number);
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 12 });
  return (
    <Part title={t("en", "trend.title")}>
      <Text emphasis="secondary">{t("en", "trend.about")}</Text>
      {asTable ? (
        <Table id={id} results={results} />
      ) : (
        <>
          <Newest id={id} results={results} />
          <Text variant="bodySmall" emphasis="secondary">
            {unit ? t("en", "trend.unit", { unit }) : t("en", "trend.noUnit")}
          </Text>
          <LineChart
            points={points.map(({ day, number }) => ({ at: day, values: [number] }))}
            format={(value) => format.format(value)}
            // Numbers that hardly differ stay close together: a small change is no cliff.
            leastSpan={Math.max(...numbers.map(Math.abs)) / 5}
          />
          {points.length < results.length ? (
            <Text variant="bodySmall" emphasis="secondary">
              {t("en", "trend.notDrawn")}
            </Text>
          ) : null}
        </>
      )}
      {areSomeHidden ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "trend.hidden")}
        </Text>
      ) : null}
      <Button
        look="quiet"
        label={t("en", asTable ? "trend.showChart" : "trend.showTable")}
        onPress={() => setAsTable(!asTable)}
      />
    </Part>
  );
}

/** The page has the opened one large already. If that is an older one, this says the newest. */
function Newest({ id, results }: { id: string; results: Result[] }) {
  const dates = useDates();
  const newest = results.find((one) => testValue(one) !== null);
  if (!newest || newest.id === id) return null;
  const day = newest.takenOn ? dates.date(newest.takenOn.value) : t("en", "trend.noDate");
  return (
    <Text strong>{t("en", "phone.num.newestIs", { value: testValue(newest) ?? "", day })}</Text>
  );
}

/** All results of the test as the reports say them, also those that can't be drawn. */
function Table({ id, results }: { id: string; results: Result[] }) {
  const go = useGo();
  const dates = useDates();
  return (
    <Rows>
      {results.map((one) => {
        const { value, said, notes } = resultInRow(one);
        const isOpened = one.id === id;
        const day = one.takenOn ? dates.date(one.takenOn.value) : t("en", "trend.noDate");
        const all = [
          ...(testValue(one) ? [] : [t("en", "trend.noValue")]),
          ...notes,
          ...(one.referenceRange ? [`${t("en", "field.testRange")}: ${one.referenceRange}`] : []),
          ...(isOpened ? [t("en", "phone.num.thisOne")] : []),
        ];
        return (
          <Row
            key={one.id}
            title={day}
            note={all}
            value={value}
            accessibilityLabel={[day, ...all, said].filter(Boolean).join(", ")}
            onPress={
              isOpened
                ? undefined
                : () => go.to(recordRoutes("results").one, { kind: "results", id: one.id })
            }
          />
        );
      })}
    </Rows>
  );
}
