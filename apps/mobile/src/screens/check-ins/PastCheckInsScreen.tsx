import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { Button, Empty, Heading, Loading, LoadFailed, Row, Rows, Screen, useLoad } from "../../ui";
import { dayInWords, timeInWords } from "../daily/words";

import { inShort } from "./answers";
import { dayOf, loadNewest } from "./load";
import { Summary } from "./Summary";

import type { CheckIn } from "@familia/domain";

const PART = 50;

/** All check-ins by day, and what they say about a period. */
export function PastCheckInsScreen() {
  const go = useGo();
  const count = useRef(PART);
  const { data, failed, reload } = useLoad(
    () => loadNewest(count.current),
    t("en", "journal.loadFailed"),
  );
  const [busy, setBusy] = useState(false);

  async function onOlder() {
    count.current += PART;
    setBusy(true);
    await reload();
    setBusy(false);
  }

  return (
    <Screen intro={t("en", "journal.intro")}>
      <Button label={t("en", "journal.new")} onPress={() => go.to("CheckIn", { fromList: true })} />
      {data === null && !failed ? <Loading /> : null}
      {data?.some.length === 0 ? <Empty text={t("en", "journal.none")} /> : null}
      {data && data.some.length > 0 ? (
        <>
          <Summary />
          <Heading>{t("en", "journal.byDay")}</Heading>
          <Days checkIns={data.some} />
        </>
      ) : null}
      {failed ? <LoadFailed message={failed} onRetry={() => void reload()} /> : null}
      {data?.hasMore && !failed ? (
        <Button
          look="second"
          label={t("en", "journal.older")}
          busy={busy}
          onPress={() => void onOlder()}
        />
      ) : null}
    </Screen>
  );
}

function Days({ checkIns }: { checkIns: CheckIn[] }) {
  const locale = useLocale();
  const go = useGo();
  const byDay = new Map<string, CheckIn[]>();
  for (const one of checkIns) {
    const key = dayOf(one.scoredAt);
    byDay.set(key, [...(byDay.get(key) ?? []), one]);
  }
  return [...byDay].map(([key, some]) => (
    <View key={key} style={styles.day}>
      <Heading level={3}>{dayInWords(locale, key)}</Heading>
      <Rows>
        {some.map((one) => (
          <Row
            key={one.id}
            title={timeInWords(locale, one.scoredAt)}
            note={inShort(one)}
            onPress={() => go.to("OneCheckIn", { id: one.id })}
          />
        ))}
      </Rows>
    </View>
  ));
}

const styles = StyleSheet.create({ day: { gap: space.s2 } });
