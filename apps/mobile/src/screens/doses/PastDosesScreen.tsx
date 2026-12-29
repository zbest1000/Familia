import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useLocale } from "../../lib/signed-in";
import { Button, Empty, Heading, Loading, LoadFailed, Screen, useBack, useLoad } from "../../ui";
import { dayInWords } from "../daily/words";

import { DoseList, WhichOne } from "./DoseList";
import { zoneHere } from "./words";

/** What was marked on each day. Never a score, and never that a dose was missed. */
export function PastDosesScreen() {
  /** The last day of each part that they went back to. Without any it is the newest. */
  const [untils, setUntils] = useState<string[]>([]);
  const until = untils.at(-1);
  // On Android, Back leads to the newer days that they came from.
  useBack(() => {
    if (untils.length === 0) return false;
    setUntils(untils.slice(0, -1));
    return true;
  });
  return (
    <Days
      // Another screen for other days, so that it begins at its top.
      key={until ?? "newest"}
      until={until}
      onOlder={(day) => setUntils([...untils, day])}
      onNewest={() => setUntils([])}
    />
  );
}

function Days({
  until,
  onOlder,
  onNewest,
}: {
  until: string | undefined;
  onOlder: (until: string) => void;
  onNewest: () => void;
}) {
  const locale = useLocale();
  const { data, failed, reload } = useLoad(
    () => api.getDoseHistory(zoneHere(), until),
    t("en", "doses.loadFailed"),
  );
  const older = data?.olderUntil;
  return (
    <Screen intro={t("en", "doses.past.intro")}>
      {failed ? <LoadFailed message={failed} onRetry={() => void reload()} /> : null}
      {!data && !failed ? <Loading /> : null}
      {data?.days.length === 0 ? <Empty text={t("en", "doses.past.none")} /> : null}
      {data?.days.map(({ day, doses }) => (
        <View key={day} style={styles.day}>
          <Heading>{dayInWords(locale, day)}</Heading>
          <DoseList doses={doses} medications={data.medications} reload={reload} />
        </View>
      ))}
      {data ? <WhichOne medications={data.medications} /> : null}
      {older ? (
        <Button look="second" label={t("en", "doses.past.older")} onPress={() => onOlder(older)} />
      ) : null}
      {until ? (
        <Button look="second" label={t("en", "doses.past.newest")} onPress={onNewest} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ day: { gap: space.s2 } });
