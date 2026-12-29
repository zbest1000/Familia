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

import {
  Empty,
  Fact,
  Facts,
  Lead,
  Part,
  Row,
  Rows,
  Screen,
  Text,
  useLargeText,
  WhenLoaded,
} from "../../ui";

import { Estimates, useDayInWords, useShortDay } from "./Estimates";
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
    <Screen intro={t("en", "cycle.past.explained")} parts>
      <WhenLoaded of={useCycle()}>
        {(calendar) =>
          calendar.on ? <Past calendar={calendar} /> : <Empty text={t("en", "cycle.past.off")} />
        }
      </WhenLoaded>
    </Screen>
  );
}

/** "28", with "days" behind it in smaller letters. */
const asLead = (days: number) => ({
  number: String(days),
  unit: t("en", days === 1 ? "phone.body.unit.oneDay" : "phone.body.unit.days"),
});

function Past({ calendar }: { calendar: CycleCalendar }) {
  const inWords = useDayInWords();
  const isLarge = useLargeText();
  const { lastStart, cycles, usual, estimate } = summarizeCycles(calendar.days, todayHere());
  const notYet = t("en", "cycle.past.notYet");
  const [cycleName, periodName] = [
    t("en", "cycle.past.usualCycle"),
    t("en", "cycle.past.usualPeriod"),
  ];
  return (
    <>
      <View style={styles.usual}>
        {usual ? (
          <View style={isLarge ? styles.below : styles.beside}>
            <View style={!isLarge && styles.half}>
              <Lead
                above={cycleName}
                {...asLead(usual.cycleDays)}
                below={
                  usual.shortest === usual.longest
                    ? undefined
                    : t("en", "cycle.past.between", {
                        shortest: usual.shortest,
                        longest: usual.longest,
                      })
                }
              />
            </View>
            <View style={!isLarge && styles.half}>
              <Lead above={periodName} {...asLead(usual.periodDays)} />
            </View>
          </View>
        ) : null}
        <Facts>
          {usual ? null : <Fact name={cycleName} value={notYet} />}
          {usual ? null : <Fact name={periodName} value={notYet} />}
          <Fact
            name={t("en", "cycle.past.lastStart")}
            value={lastStart ? inWords(lastStart) : t("en", "cycle.past.noPeriod")}
          />
        </Facts>
        {usual ? (
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "cycle.past.how")}
          </Text>
        ) : null}
      </View>

      <Part title={t("en", "cycle.past.list")}>
        {cycles.length === 0 ? (
          <Text emphasis="secondary">{t("en", "cycle.past.none")}</Text>
        ) : (
          <Rows>
            {[...cycles].reverse().map((cycle) => (
              <OneCycle key={cycle.start} cycle={cycle} />
            ))}
          </Rows>
        )}
      </Part>

      <Part title={t("en", "cycle.estimates")}>
        <Estimates estimate={estimate} />
      </Part>
    </>
  );
}

/** From when to when, how long at the right, and why it is not used if it isn't. */
function OneCycle({ cycle: { start, end, days, periodDays, leftOut } }: { cycle: Cycle }) {
  const inWords = useDayInWords();
  const short = useShortDay();
  const isInOneYear = start.slice(0, 4) === end.slice(0, 4);
  const range = t("en", "cycle.past.range", {
    start: isInOneYear ? short(start) : inWords(start),
    end: inWords(end),
  });
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const why = leftOut ? [NOTES[leftOut]] : [];
  return (
    <Row
      title={range}
      note={[t("en", "phone.body.period", { length: lengthOf(periodDays) }), ...why]}
      value={lengthOf(days)}
      // Which of the two lengths is which.
      accessibilityLabel={[
        `${range}.`,
        t("en", "cycle.past.lengths", { cycle: lengthOf(days), period: lengthOf(periodDays) }),
        ...why,
      ].join(" ")}
    />
  );
}

const styles = StyleSheet.create({
  usual: { gap: space.s4 },
  beside: { flexDirection: "row", gap: space.s4 },
  below: { gap: space.s4 },
  half: { flex: 1 },
});
