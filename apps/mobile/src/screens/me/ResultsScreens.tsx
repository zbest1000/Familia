import { t } from "@familia/copy";
import { isSensitive, partOf, type LabResult } from "@familia/domain";
import { useMemo } from "react";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { groupsOf, resultInRow } from "../../lib/me/records";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import { Add, Button, Empty, Part, Row, Rows, Screen, Text, WhenLoaded } from "../../ui";
import { RecordScreen } from "../RecordScreens";

import type { ScreenProps } from "../../features/types";
import type { Listed } from "@familia/sdk";

type Result = Listed<LabResult>;

const ROUTES = recordRoutes("results");

export function ResultsScreen() {
  const go = useGo();
  const loaded = useLoad(() => api.listLabResults(), t("en", "records.loadFailed"));
  const add = t("en", "results.add");
  const onAdd = () => go.to(ROUTES.add, { kind: "results" });
  return (
    <Screen
      parts
      intro={`${t("en", "results.about")} ${t("en", "results.typedIn")}`}
      action={<Add label={t("en", "phone.ui.add")} name={add} onPress={onAdd} />}
      refresh={loaded.refresh}
    >
      <WhenLoaded of={loaded}>
        {(all) =>
          all.length === 0 ? (
            <Empty kind="results" text={t("en", "results.none")}>
              <Button label={add} onPress={onAdd} />
            </Empty>
          ) : (
            <Lists all={all} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** The current ones, those that are cancelled or a mistake, and the sensitive ones, covered. */
function Lists({ all }: { all: Result[] }) {
  const covered = all.filter(isSensitive);
  const open = all.filter((one) => !covered.includes(one));
  const past = open.filter((one) => partOf("results", one) === "past");
  const current = open.filter((one) => !past.includes(one));
  const isAlone = current.length === all.length;
  if (isAlone) return <Groups results={current} />;
  return (
    <>
      {current.length > 0 ? (
        <Part title={t("en", "results.current")}>
          <Groups results={current} />
        </Part>
      ) : null}
      {past.length > 0 ? (
        <Part title={t("en", "results.past")}>
          <Groups results={past} />
        </Part>
      ) : null}
      {covered.length > 0 ? (
        <Part title={t("en", "phone.num.sensitive")}>
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "phone.records.sensitiveHint")}
          </Text>
          <Rows>
            {covered.map((one) => (
              <Covered key={one.id} id={one.id} createdAt={one.createdAt} />
            ))}
          </Rows>
        </Part>
      ) : null}
    </>
  );
}

const useOpen = () => {
  const go = useGo();
  return (id: string) => go.to(ROUTES.one, { kind: "results", id });
};

/** One row for each test. It opens the newest result, whose page leads to the older ones. */
function Groups({ results }: { results: Result[] }) {
  const open = useOpen();
  const dates = useDates();
  const groups = useMemo(() => groupsOf(results), [results]);
  return (
    <Rows>
      {groups.map((group) => {
        const [one] = group;
        if (!one) return null;
        const { value, said, notes } = resultInRow(one);
        const when = [
          one.takenOn && dates.date(one.takenOn.value),
          group.length > 1 && t("en", "phone.num.count", { count: group.length }),
        ]
          .filter(Boolean)
          .join(" · ");
        const [first, ...others] = value ? [when, ...notes] : [...notes, when];
        const all = [first, ...others].filter((says): says is string => Boolean(says));
        return (
          <Row
            key={one.id}
            title={one.name}
            note={all}
            value={value}
            accessibilityLabel={[one.name, ...all, said].filter(Boolean).join(", ")}
            onPress={() => open(one.id)}
          />
        );
      })}
    </Rows>
  );
}

/** It gets nothing of a sensitive one, and also not when the sample was taken. */
function Covered({ id, createdAt }: { id: string; createdAt: string }) {
  const open = useOpen();
  const dates = useDates();
  return (
    <Row
      kind="covered"
      title={t("en", "results.sensitive")}
      note={t("en", "records.addedOn", { date: dates.day(createdAt) })}
      onPress={() => open(id)}
    />
  );
}

/** As every other record, with the chart of the test below it. The chart leads to others of it. */
export function ResultScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  // Another one begins anew: at the top, and covered if it is sensitive.
  return <RecordScreen key={id} route={{ params: { kind: "results", id } }} />;
}
