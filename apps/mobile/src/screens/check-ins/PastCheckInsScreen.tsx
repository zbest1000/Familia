import { t } from "@familia/copy";
import { knownInWords } from "@familia/domain";
import { space } from "@familia/tokens";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import {
  Add,
  Button,
  Empty,
  Heading,
  LoadFailed,
  Part,
  Row,
  Rows,
  Screen,
  useDayInWords,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { timeInWords } from "../daily/words";

import { inRow, inOneSentence } from "./answers";
import { dayOf, loadNewest } from "./load";
import { Summary } from "./Summary";

import type { CheckIn } from "@familia/domain";

const PART = 50;

/** What all check-ins say about a period, and then each of them by day. */
export function PastCheckInsScreen() {
  const go = useGo();
  const count = useRef(PART);
  const list = useLoad(() => loadNewest(count.current), t("en", "phone.day.checkInsFailed"));
  const [busy, setBusy] = useState(false);
  const onNew = () => go.to("CheckIn", { fromList: true });

  // With rows there, only older ones can have failed. That is said at the end, where they pressed.
  const olderFailed = list.data?.some.length ? list.failed : null;

  async function load() {
    setBusy(true);
    await list.reload();
    setBusy(false);
  }
  function onOlder() {
    count.current += PART;
    void load();
  }

  return (
    <Screen
      intro={t("en", "journal.intro")}
      action={<Add label={t("en", "phone.ui.add")} name={t("en", "journal.new")} onPress={onNew} />}
      refresh={list.refresh}
      parts
    >
      <WhenLoaded of={{ ...list, failed: olderFailed ? null : list.failed }}>
        {({ some, hasMore }) =>
          some.length === 0 ? (
            <Empty kind="checkIns" text={t("en", "journal.none")}>
              <Button label={t("en", "journal.new")} onPress={onNew} />
            </Empty>
          ) : (
            <>
              <Summary />
              <Part title={t("en", "journal.byDay")}>
                <Months checkIns={some} />
              </Part>
              {olderFailed ? (
                <LoadFailed message={olderFailed} onRetry={() => void load()} />
              ) : hasMore ? (
                <Button
                  look="second"
                  label={t("en", "journal.older")}
                  busy={busy}
                  onPress={onOlder}
                />
              ) : null}
            </>
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** One row for each, in the months in which they were. Nobody reads fifty days in one piece. */
function Months({ checkIns }: { checkIns: CheckIn[] }) {
  const locale = useLocale();
  const go = useGo();
  const inWords = useDayInWords();
  const byMonth = new Map<string, CheckIn[]>();
  for (const one of checkIns) {
    const month = dayOf(one.scoredAt).slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), one]);
  }
  return [...byMonth].map(([month, some]) => (
    <View key={month} style={styles.month}>
      <Heading level={3}>{knownInWords(locale, month)}</Heading>
      <Rows>
        {some.map((one) => {
          const title = t("en", "date.at", {
            date: inWords(new Date(one.scoredAt)),
            time: timeInWords(locale, one.scoredAt),
          });
          return (
            <Row
              key={one.id}
              title={title}
              note={inRow(one)}
              accessibilityLabel={`${title}, ${inOneSentence(one)}`}
              onPress={() => go.to("OneCheckIn", { id: one.id })}
            />
          );
        })}
      </Rows>
    </View>
  ));
}

const styles = StyleSheet.create({ month: { gap: space.s2, paddingBottom: space.s3 } });
