import { t } from "@familia/copy";
import {
  LONGEST_CYCLE_USED,
  SHORTEST_CYCLE_USED,
  summarizeCycles,
  todayHere,
  type Cycle,
  type CycleCalendar,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { Card, Empty, Heading, Screen, Text, WhenLoaded } from "../../ui";

import { Estimates, useDayInWords } from "./Estimates";
import { useCycle } from "./use-cycle";

/** "28 days" */
const lengthOf = (days: number) =>
  days === 1 ? t("en", "cycle.past.oneDay") : t("en", "cycle.past.days", { count: days });

/** Why a cycle is not used. It says nothing about the person. */
const NOTES = {
  long: t("en", "cycle.past.long", { days: LONGEST_CYCLE_USED }),
  short: t("en", "cycle.past.short", { days: SHORTEST_CYCLE_USED }),
  after_short: t("en", "cycle.past.afterShort"),
} satisfies Record<NonNullable<Cycle["leftOut"]>, string>;

export function PastCyclesScreen() {
  return (
    <Screen intro={t("en", "cycle.past.explained")}>
      <WhenLoaded of={useCycle()}>
        {(calendar) =>
          calendar.on ? <Past calendar={calendar} /> : <Empty text={t("en", "cycle.past.off")} />
        }
      </WhenLoaded>
    </Screen>
  );
}

function Fact({ name, value, more }: { name: string; value: string; more?: string | null }) {
  return (
    // One stop for a screen reader, which says the value after its name.
    <View accessible style={styles.fact}>
      <Text>{name}</Text>
      <Text style={styles.strong}>{value}</Text>
      {more ? (
        <Text variant="bodySmall" emphasis="secondary">
          {more}
        </Text>
      ) : null}
    </View>
  );
}

function Past({ calendar }: { calendar: CycleCalendar }) {
  const inWords = useDayInWords();
  const { lastStart, cycles, usual, estimate } = summarizeCycles(calendar.days, todayHere());
  const notYet = t("en", "cycle.past.notYet");
  return (
    <>
      <Card style={styles.card}>
        <Fact
          name={t("en", "cycle.past.usualCycle")}
          value={usual ? lengthOf(usual.cycleDays) : notYet}
          more={
            usual && usual.shortest !== usual.longest
              ? t("en", "cycle.past.between", {
                  shortest: usual.shortest,
                  longest: usual.longest,
                })
              : null
          }
        />
        <Fact
          name={t("en", "cycle.past.usualPeriod")}
          value={usual ? lengthOf(usual.periodDays) : notYet}
        />
        <Fact
          name={t("en", "cycle.past.lastStart")}
          value={lastStart ? inWords(lastStart) : t("en", "cycle.past.noPeriod")}
        />
      </Card>
      {usual ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "cycle.past.how")}
        </Text>
      ) : null}

      <Heading>{t("en", "cycle.past.list")}</Heading>
      {cycles.length === 0 ? (
        <Text>{t("en", "cycle.past.none")}</Text>
      ) : (
        <Card style={styles.card}>
          {[...cycles].reverse().map(({ start, end, days, periodDays, leftOut }) => (
            <View key={start} accessible style={styles.fact}>
              <Text style={styles.strong}>
                {t("en", "cycle.past.range", { start: inWords(start), end: inWords(end) })}
              </Text>
              <Text>
                {t("en", "cycle.past.lengths", {
                  cycle: lengthOf(days),
                  period: lengthOf(periodDays),
                })}
              </Text>
              {leftOut ? (
                <Text variant="bodySmall" emphasis="secondary">
                  {/* eslint-disable-next-line security/detect-object-injection -- one of three names */}
                  {NOTES[leftOut]}
                </Text>
              ) : null}
            </View>
          ))}
        </Card>
      )}

      <Heading>{t("en", "cycle.estimates")}</Heading>
      <Card>
        <Estimates estimate={estimate} />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s4 },
  fact: { gap: space.s1 },
  strong: { fontWeight: "500" },
});
