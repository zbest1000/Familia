import { t } from "@familia/copy";
import { isSensitive, partOf, type LabResult } from "@familia/domain";
import { Text } from "@familia/ui-mobile";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { marksOf, testValue } from "../../lib/me/records";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import { Button, Empty, Heading, Row, Rows, Screen, WhenLoaded } from "../../ui";
import { RecordScreen } from "../RecordScreens";

import type { ScreenProps } from "../../features/types";
import type { Listed } from "@familia/sdk";

type Result = Listed<LabResult>;

const ROUTES = recordRoutes("results");

export function ResultsScreen() {
  const go = useGo();
  const loaded = useLoad(() => api.listLabResults(), t("en", "records.loadFailed"));
  return (
    <Screen intro={`${t("en", "results.about")} ${t("en", "results.typedIn")}`}>
      <WhenLoaded of={loaded}>
        {(all) =>
          all.length === 0 ? <Empty text={t("en", "results.none")} /> : <Lists all={all} />
        }
      </WhenLoaded>
      <Button
        label={t("en", "results.add")}
        onPress={() => go.to(ROUTES.add, { kind: "results" })}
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
        <Text variant="bodySmall">{t("en", "phone.records.sensitiveHint")}</Text>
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
            onPress={() => go.to(ROUTES.one, { kind: "results", id: one.id })}
          />
        );
      })}
    </Rows>
  );
}

/** As every other record, with the chart of the test below it. */
export function ResultScreen({ route }: ScreenProps<{ id: string }>) {
  return <RecordScreen route={{ params: { kind: "results", id: route.params.id } }} />;
}
