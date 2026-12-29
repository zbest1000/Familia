import { t } from "@familia/copy";
import { calendarDay, progressOn } from "@familia/domain";
import { space } from "@familia/tokens";
import { useIsFocused } from "@react-navigation/native";
import { StyleSheet } from "react-native";

import { api } from "../../lib/api";
import { useGo } from "../../navigation/go";
import { Button, Card, Heading, Text, useLoad } from "../../ui";

import { progressInWords, useDateInWords } from "./words";

/**
 * On Home only if the person turned it on. Until then the API doesn't even send the date. It is
 * a new one each time that they come to Home, so that nothing old shows after they turned it off.
 */
export const PregnancyHomeCard = () => (useIsFocused() ? <Shown /> : null);

function Shown() {
  const go = useGo();
  const { day } = useDateInWords();
  // Its own screen says if it can't be loaded. Here nothing is said.
  const { data: shown } = useLoad(() => api.pregnancyOnHome().catch(() => null));
  const progress = shown?.dueDate ? progressOn(shown.dueDate, calendarDay(new Date())) : null;
  if (!shown || !progress) return null;
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "pregnancy.title")}</Heading>
      <Text style={styles.strong}>{progressInWords(progress)}</Text>
      <Text>{t("en", "pregnancy.due", { date: day(shown.dueDate) })}</Text>
      <Button
        look="second"
        label={t("en", "pregnancy.onHome.open")}
        // There may be more cards on Home with the same word on their button.
        accessibilityLabel={`${t("en", "pregnancy.onHome.open")}: ${t("en", "pregnancy.title")}`}
        onPress={() => go.to("Weeks")}
      />
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s2 }, strong: { fontWeight: "600" } });
