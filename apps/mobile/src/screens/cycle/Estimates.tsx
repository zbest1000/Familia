import { t } from "@familia/copy";
import { knownInWords, todayHere, type CycleSummary } from "@familia/domain";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { nearDayInWords } from "../../lib/dates";
import { useLocale, useMe } from "../../lib/signed-in";
import { Text, useLargeText } from "../../ui";

/** "3 December 2026", as in the person's country. */
export function useDayInWords(): (day: string) => string {
  const locale = useLocale();
  return (day) => knownInWords(locale, day);
}

/** "3 December", for a day that is so near that the year says nothing. */
export function useShortDay(): (day: string) => string {
  const format = new Intl.DateTimeFormat(useLocale(), {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  return (day) => format.format(new Date(`${day}T00:00:00.000Z`));
}

/** The same, with the year only if the day is so far away that it could be another one. */
export function useNearDay(): (day: string) => string {
  const locale = useLocale();
  return (day) => nearDayInWords(locale, day, todayHere());
}

/** "January 6 to 14, 2027", or "6 to 14 January 2027": nothing that both days share is said twice. */
export function useRange(): (range: { start: string; end: string }) => {
  start: string;
  end: string;
} {
  const inWords = useDayInWords();
  const short = useShortDay();
  return ({ start, end }) => {
    const whole = inWords(end);
    if (start.slice(0, 4) !== end.slice(0, 4)) return { start: inWords(start), end: whole };
    if (start.slice(0, 7) !== end.slice(0, 7)) return { start: short(start), end: whole };
    const [first, last] = [start, end].map((day) => String(Number(day.slice(8)))) as [
      string,
      string,
    ];
    // Where the day comes first, the month is said once, behind both.
    if (whole.startsWith(`${last} `)) return { start: first, end: whole };
    const month = short(end).replace(` ${last}`, "");
    return {
      start: short(start),
      end: whole.startsWith(`${month} ${last}`) ? whole.slice(month.length + 1) : whole,
    };
  };
}

/** Never without this next to an estimate. */
export const EstimateWarning = () => <Text strong>{t("en", "cycle.estimates.warning")}</Text>;

/** The rule for these days is a medical one that no doctor has reviewed. */
function useFertile({ estimate }: Pick<CycleSummary, "estimate">) {
  const { testersOnly } = useMe();
  return testersOnly && estimate && !estimate.isOver ? estimate.fertile : null;
}

/**
 * What the calendar is about: when the next period may start, and directly below it what an
 * estimate is not good for. Until when it may last, and what it comes from, stands in "Your cycles":
 * the month should be seen without scrolling. It does not say "late", which could frighten someone.
 */
export function EstimateLead({ estimate }: Pick<CycleSummary, "estimate">) {
  const short = useShortDay();
  const isLarge = useLargeText();
  if (!estimate || estimate.isOver) {
    return (
      <View style={styles.few}>
        <Text>{t("en", estimate ? "cycle.estimates.over" : "phone.body.none")}</Text>
        <EstimateWarning />
      </View>
    );
  }
  const date = short(estimate.period.start);
  const said = t("en", "phone.body.next", { date });
  // One sentence for whoever hears it. For the eye, its day stands out.
  const [before, after] = said.split(date).map((part) => part.trim());
  return (
    <View style={styles.lead}>
      <View accessible accessibilityLabel={said} style={styles.lead}>
        {before ? <Text emphasis="secondary">{before}</Text> : null}
        {/* A long month would not fit on one line in the larger letters. */}
        <Text variant={isLarge ? "h1" : "number"}>{date}</Text>
        {after ? <Text emphasis="secondary">{after}</Text> : null}
      </View>
      <EstimateWarning />
    </View>
  );
}

/** When the next period may be, in one sentence with both days. */
function PeriodEstimate({ estimate }: Pick<CycleSummary, "estimate">) {
  const inWords = useDayInWords();
  const range = useRange();
  if (!estimate) return <Text>{t("en", "cycle.estimates.none")}</Text>;
  if (estimate.isOver) return <Text>{t("en", "cycle.estimates.over")}</Text>;
  const { start, end } = estimate.period;
  return (
    <Text>
      {start === end
        ? t("en", "cycle.estimates.periodOneDay", { start: inWords(start) })
        : t("en", "cycle.estimates.period", range(estimate.period))}
    </Text>
  );
}

function FertileSentence({ estimate }: Pick<CycleSummary, "estimate">) {
  const range = useRange();
  const fertile = useFertile({ estimate });
  if (!fertile) return null;
  return <Text>{t("en", "cycle.estimates.fertile", range(fertile))}</Text>;
}

const FertileSource = () => (
  <View>
    <Text variant="bodySmall" strong>
      {t("en", "cycle.notReviewed")}
    </Text>
    <Text variant="legal" emphasis="secondary">
      {t("en", "cycle.fertile.source")}
    </Text>
  </View>
);

/** The green days in words, with where they come from. Nothing where they may not be shown. */
export function FertileDays({ estimate }: Pick<CycleSummary, "estimate">) {
  if (!useFertile({ estimate })) return null;
  return (
    <View style={styles.few}>
      <FertileSentence estimate={estimate} />
      <EstimateWarning />
      <FertileSource />
    </View>
  );
}

/** In words what the calendar draws, and where it comes from. */
export function Estimates({ estimate }: Pick<CycleSummary, "estimate">) {
  const fertile = useFertile({ estimate });
  return (
    <View style={styles.few}>
      <PeriodEstimate estimate={estimate} />
      <FertileSentence estimate={estimate} />
      <EstimateWarning />
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "cycle.estimates.from")}
      </Text>
      {fertile ? <FertileSource /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ few: { gap: space.s2 }, lead: { gap: space.s1 } });
