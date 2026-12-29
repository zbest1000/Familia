import { t } from "@familia/copy";
import { needsRefillSoon } from "@familia/domain";
import { space } from "@familia/tokens";
import { StyleSheet } from "react-native";

import { useGo } from "../../navigation/go";
import { Button, Card, Heading, Text } from "../../ui";

import { useToday } from "./TodayScreen";

/**
 * On Home, for whoever has dose times or a refill coming. Only how many: others can see that
 * screen. If it can't be loaded, nothing is said, and Records still leads there.
 */
export function DosesCard() {
  const go = useGo();
  const { data: day, failed } = useToday();
  if (!day || failed) return null;
  const isRefillSoon = day.medications.some(needsRefillSoon);
  if (day.doses.length === 0 && !isRefillSoon) return null;
  const left = day.doses.filter(({ state }) => state === "open").length;
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "doses.title")}</Heading>
      {day.doses.length > 0 ? (
        <Text>
          {left > 0 ? t("en", "doses.home.left", { count: left }) : t("en", "doses.home.none")}
        </Text>
      ) : null}
      {isRefillSoon ? <Text>{t("en", "doses.home.refill")}</Text> : null}
      <Button look="second" label={t("en", "doses.home.open")} onPress={() => go.to("Doses")} />
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s3 } });
