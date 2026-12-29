import { t, type CopyKey } from "@familia/copy";
import { isSensitive, partOf, trendOf, type LabResult, type LabTrend } from "@familia/domain";
import { isNotFound, type Listed } from "@familia/sdk";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { marksOf, testValue } from "../../lib/me/records";
import { useLoad } from "../../lib/use-load";
import { openWebsite } from "../../lib/website";
import { useGo } from "../../navigation/go";
import { Button, Empty, Heading, LoadFailed, Row, Rows, Screen, WhenLoaded } from "../../ui";

import { Known, styles } from "./parts";
import { TrendChart } from "./TrendChart";

import type { ScreenProps } from "../../features/types";

type Result = Listed<LabResult>;

export function ResultsScreen() {
  const loaded = useLoad(() => api.listLabResults(), t("en", "records.loadFailed"));
  return (
    <Screen intro={`${t("en", "results.about")} ${t("en", "results.typedIn")}`}>
      <WhenLoaded of={loaded}>
        {(all) =>
          all.length === 0 ? <Empty text={t("en", "results.none")} /> : <Lists all={all} />
        }
      </WhenLoaded>
      <Text>{t("en", "phone.records.website")}</Text>
      <Button
        look="second"
        role="link"
        label={t("en", "results.add")}
        onPress={() => void openWebsite("/records/results/new")}
      />
    </Screen>
  );
}

function Lists({ all }: { all: Result[] }) {
  const past = all.filter((one) => partOf("results", one) === "past");
  const current = all.filter((one) => !past.includes(one));
  return (
    <>
      <Heading>{t("en", "results.current")}</Heading>
      {current.length > 0 ? (
        <ResultRows results={current} />
      ) : (
        <Text>{t("en", "results.noCurrent")}</Text>
      )}
      {past.length > 0 ? (
        <>
          <Heading>{t("en", "results.past")}</Heading>
          <ResultRows results={past} />
        </>
      ) : null}
      {all.some(isSensitive) ? (
        <Text variant="bodySmall">{t("en", "records.sensitiveHint")}</Text>
      ) : null}
    </>
  );
}

function ResultRows({ results }: { results: Result[] }) {
  const go = useGo();
  const dates = useDates();
  return (
    <Rows>
      {results.map((one) => {
        // Nothing of a sensitive one, and also not when the sample was taken.
        const isHidden = isSensitive(one);
        const note = isHidden
          ? t("en", "records.addedOn", { date: dates.day(one.createdAt) })
          : [
              testValue(one),
              one.takenOn && dates.date(one.takenOn.value),
              ...marksOf("results", one),
            ]
              .filter(Boolean)
              .join(" · ");
        return (
          <Row
            key={one.id}
            kind="results"
            title={isHidden ? t("en", "results.sensitive") : one.name}
            note={note}
            onPress={() => go.to("LabResult", { id: one.id })}
          />
        );
      })}
    </Rows>
  );
}

/** All that is known about one result. It was opened, so it says the name of a sensitive one. */
export function ResultScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const loaded = useLoad(
    async () => {
      try {
        return { result: await api.getLabResult(id) };
      } catch (err) {
        if (isNotFound(err)) return { result: null };
        throw err;
      }
    },
    t("en", "records.oneLoadFailed"),
  );
  return (
    <Screen>
      <WhenLoaded of={loaded}>
        {({ result }) =>
          result ? (
            <>
              <Details result={result} />
              <Trend key={result.updatedAt} id={result.id} />
            </>
          ) : (
            <Text>{t("en", "record.notFound")}</Text>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function Details({ result }: { result: Result }) {
  const dates = useDates();
  const marks = marksOf("results", result, { onItsPage: true });
  const rows: [CopyKey, string | null | undefined][] = [
    ["field.testValue", testValue(result)],
    // As the report has them. Nothing here says what they mean.
    ["field.testRange", result.referenceRange],
    ["field.testFlag", result.flag],
    ["field.takenOn", result.takenOn && dates.date(result.takenOn.value)],
    ["field.performedBy", result.performedBy],
    ["field.panel", result.panel],
    ["field.notes", result.notes],
    ["record.source", t("en", `record.source.${result.source}` as CopyKey)],
    ["record.added", dates.day(result.createdAt)],
    ["record.isSensitive", isSensitive(result) ? t("en", "record.isSensitive.yes") : null],
  ];
  return (
    <>
      <Heading>{result.name}</Heading>
      {marks.length > 0 ? <Text>{marks.join(" · ")}</Text> : null}
      <Card style={styles.gap}>
        {rows.map(([name, value]) => (
          <Known key={name} name={t("en", name)} value={value} />
        ))}
      </Card>
      <Text variant="bodySmall">{t("en", "phone.records.website")}</Text>
      <Button
        look="second"
        role="link"
        label={t("en", "phone.manageOnWebsite")}
        onPress={() => void openWebsite("/records/results")}
      />
    </>
  );
}

/** How this test went over time. Nothing, if there is no other to compare it with. */
function Trend({ id }: { id: string }) {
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
