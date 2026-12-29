import { t } from "@familia/copy";
import { summarizeCycles, todayHere, type CycleDay, type CycleSummary } from "@familia/domain";
import { useIsFocused } from "@react-navigation/native";

import { api } from "../../lib/api";
import { nearDayInWords } from "../../lib/dates";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { Row, Rows, useLoad } from "../../ui";

/** The days, only if the person wants to see it on Home. Any failure is a no. */
async function loadShown(): Promise<CycleDay[] | null> {
  try {
    if (!(await api.getCycleSettings()).showOnHome) return null;
    const { on, days } = await api.getCycle();
    return on ? days : null;
  } catch {
    return null;
  }
}

/**
 * On Home, for someone who turned that on. For everyone else there is nothing, also when it
 * can't be loaded: nobody should learn from Home that there is such a calendar. It is a new one
 * each time that they come to Home, so that nothing old shows after they turned it off.
 */
export const CycleHomeCard = () => (useIsFocused() ? <Shown /> : null);

/** What the calendar says, without the word "late", which could frighten someone. */
function estimateInWords(locale: string, estimate: CycleSummary["estimate"]): string {
  // What it needs for one stands in the calendar. Here that would be longer than the day itself.
  if (!estimate) return t("en", "phone.home.noEstimate");
  if (estimate.isOver) return t("en", "cycle.estimates.over");
  // The same sentence as in the calendar. How long it may last stands there.
  const date = nearDayInWords(locale, estimate.period.start, todayHere());
  return `${t("en", "phone.body.next", { date })}.`;
}

function Shown() {
  const locale = useLocale();
  const go = useGo();
  const { data: days } = useLoad(loadShown);
  if (!days) return null;
  const { estimate } = summarizeCycles(days, todayHere());
  return (
    <Rows>
      <Row
        kind="period"
        title={t("en", "cycle.title")}
        note={[
          estimateInWords(locale, estimate),
          // Never without this next to an estimate.
          ...(estimate ? [t("en", "cycle.estimates.warning")] : []),
        ]}
        onPress={() => go.to("Cycle")}
      />
    </Rows>
  );
}
