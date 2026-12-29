import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { Button, Card, Problem, Text } from "../../ui";

import { inShort } from "./answers";

import type { CheckIn } from "@familia/domain";

/** Asks which one to keep, when what is saved says something else than what they entered. */
export function WhichOne({
  question,
  saved,
  busy,
  problem,
  onMine,
  onSaved,
}: {
  question: string;
  saved: CheckIn;
  busy: boolean;
  problem: string | null;
  onMine: () => void;
  onSaved: () => void;
}) {
  return (
    <Card style={styles.card}>
      <Problem text={question} />
      {problem === question ? null : <Problem text={problem} />}
      <View>
        <Text style={styles.name}>{t("en", "journal.edit.changed.there")}</Text>
        <Text>{inShort(saved)}</Text>
        {saved.freeText?.trim() ? <Text>{saved.freeText}</Text> : null}
      </View>
      <Button
        look="second"
        label={t("en", "journal.edit.changed.mine")}
        busy={busy}
        onPress={onMine}
      />
      <Button
        look="second"
        label={t("en", "journal.edit.changed.theirs")}
        disabled={busy}
        onPress={onSaved}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  name: { fontWeight: "500" },
});
