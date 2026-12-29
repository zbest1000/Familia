import { t } from "@familia/copy";
import { knownInWords, type CycleSummary } from "@familia/domain";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { useLocale, useMe } from "../../lib/signed-in";
import { Text } from "../../ui";

/** "3 December 2026", as in the person's country. */
export function useDayInWords(): (day: string) => string {
  const locale = useLocale();
  return (day) => knownInWords(locale, day);
}

/** Never without this next to an estimate. */
export const EstimateWarning = () => (
  <Text style={styles.strong}>{t("en", "cycle.estimates.warning")}</Text>
);

/** When the next period may be. It does not say "late", which could frighten someone. */
export function PeriodEstimate({ estimate }: Pick<CycleSummary, "estimate">) {
  const inWords = useDayInWords();
  if (!estimate) return <Text>{t("en", "cycle.estimates.none")}</Text>;
  if (estimate.isOver) return <Text>{t("en", "cycle.estimates.over")}</Text>;
  const { start, end } = estimate.period;
  return (
    <Text>
      {start === end
        ? t("en", "cycle.estimates.periodOneDay", { start: inWords(start) })
        : t("en", "cycle.estimates.period", { start: inWords(start), end: inWords(end) })}
    </Text>
  );
}

/** In words what the calendar draws, and where it comes from. */
export function Estimates({ estimate }: Pick<CycleSummary, "estimate">) {
  const inWords = useDayInWords();
  // The rule for these days is a medical one that no doctor has reviewed.
  const { testersOnly } = useMe();
  const fertile = testersOnly && estimate && !estimate.isOver ? estimate.fertile : null;
  return (
    <View style={styles.all}>
      <PeriodEstimate estimate={estimate} />
      {fertile ? (
        <Text>
          {t("en", "cycle.estimates.fertile", {
            start: inWords(fertile.start),
            end: inWords(fertile.end),
          })}
        </Text>
      ) : null}
      <EstimateWarning />
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "cycle.estimates.from")}
      </Text>
      {fertile ? (
        <View>
          <Text variant="bodySmall" style={styles.strong}>
            {t("en", "cycle.notReviewed")}
          </Text>
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "cycle.fertile.source")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: space.s3 }, strong: { fontWeight: "500" } });
