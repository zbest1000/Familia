import { t } from "@familia/copy";
import { summarizeCycles, todayHere, type CycleDay } from "@familia/domain";
import { space } from "@familia/tokens";
import { useIsFocused } from "@react-navigation/native";
import { StyleSheet } from "react-native";

import { api } from "../../lib/api";
import { useGo } from "../../navigation/go";
import { Button, Card, Heading, useLoad } from "../../ui";

import { EstimateWarning, PeriodEstimate } from "./Estimates";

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

function Shown() {
  const go = useGo();
  const { data: days } = useLoad(loadShown);
  if (!days) return null;
  const { estimate } = summarizeCycles(days, todayHere());
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "cycle.home.title")}</Heading>
      <PeriodEstimate estimate={estimate} />
      {estimate ? <EstimateWarning /> : null}
      <Button look="second" label={t("en", "cycle.home.open")} onPress={() => go.to("Cycle")} />
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s2 } });
