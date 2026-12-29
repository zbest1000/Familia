import { t } from "@familia/copy";
import { isSensitive, trendOf, type LabResult, type LabTrend } from "@familia/domain";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { testValue } from "../../lib/me/records";
import { useLoad } from "../../lib/use-load";
import { Button, Heading, LoadFailed } from "../../ui";

import { styles } from "./parts";
import { TrendChart } from "./TrendChart";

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
  return <TrendCard trend={trend} areSomeHidden={areSomeHidden} />;
}

function TrendCard({ trend, areSomeHidden }: { trend: LabTrend<Result>; areSomeHidden: boolean }) {
  const [asTable, setAsTable] = useState(false);
  const { unit, points, results } = trend;
  return (
    <Card style={styles.gap}>
      <Heading>{t("en", "trend.title")}</Heading>
      <Text>{t("en", "trend.about")}</Text>
      {asTable ? (
        <Table results={results} />
      ) : (
        <>
          <Text variant="bodySmall">
            {unit ? t("en", "trend.unit", { unit }) : t("en", "trend.noUnit")}
          </Text>
          <TrendChart points={points} />
          {points.length < results.length ? (
            <Text variant="bodySmall">{t("en", "trend.notDrawn")}</Text>
          ) : null}
        </>
      )}
      {areSomeHidden ? <Text variant="bodySmall">{t("en", "trend.hidden")}</Text> : null}
      <Button
        look="second"
        label={t("en", asTable ? "trend.showChart" : "trend.showTable")}
        onPress={() => setAsTable(!asTable)}
      />
    </Card>
  );
}

/**
 * All results of the test as the reports say them, also those that can't be drawn. Below each
 * other and not in columns, which would not fit on a phone with large text.
 */
function Table({ results }: { results: Result[] }) {
  const dates = useDates();
  return (
    <>
      {results.map((one) => (
        <View key={one.id} accessible style={styles.apart}>
          <Text style={styles.strong}>
            {one.takenOn ? dates.date(one.takenOn.value) : t("en", "trend.noDate")}
          </Text>
          <Text>{testValue(one) ?? t("en", "trend.noValue")}</Text>
          {one.referenceRange ? (
            <Text variant="bodySmall">
              {t("en", "field.testRange")}: {one.referenceRange}
            </Text>
          ) : null}
          {one.flag ? (
            <Text variant="bodySmall">
              {t("en", "field.testFlag")}: {one.flag}
            </Text>
          ) : null}
        </View>
      ))}
    </>
  );
}
