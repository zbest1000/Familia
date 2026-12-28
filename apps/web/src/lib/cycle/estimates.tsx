"use client";

import { t } from "@familia/copy";
import { type CycleSummary } from "@familia/domain";
import { Text } from "@familia/ui-web";

import { useDates } from "@/lib/dates";
import { dateInWords } from "@/lib/records/dates";
import { useOnlyTesters } from "@/lib/testers";

/** "December 3, 2026", as in the person's country. */
export function useDayInWords(): (day: string) => string {
  const { locale } = useDates();
  return (day) => dateInWords(locale, { value: day, precision: "day" });
}

/** Never without this next to an estimate. */
export const EstimateWarning = () => (
  <Text className="font-medium">{t("en", "cycle.estimates.warning")}</Text>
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
  const fertile = useOnlyTesters() && estimate && !estimate.isOver ? estimate.fertile : null;
  return (
    <div className="space-y-3">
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
      <Text emphasis="secondary" className="text-sm">
        {t("en", "cycle.estimates.from")}
      </Text>
      {fertile ? (
        <div className="text-sm">
          <Text className="font-medium">{t("en", "cycle.notReviewed")}</Text>
          <Text emphasis="secondary">{t("en", "cycle.fertile.source")}</Text>
        </div>
      ) : null}
    </div>
  );
}
