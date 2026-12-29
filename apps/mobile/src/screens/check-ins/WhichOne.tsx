import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useEffect, useRef } from "react";
import { StyleSheet, View, type Text as RNText } from "react-native";

import { Button, Card, Problem, Text, useFindable } from "../../ui";
import { readFrom, usePage } from "../../ui/page";

import { inShort } from "./answers";

import type { CheckIn } from "@familia/domain";

const NAME = "which-one";

/**
 * Asks which one to keep, when what is saved says something else than what they entered. It stands
 * at the end of a long page, so the page goes to it: the button that they pressed is away meanwhile.
 */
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
  const there = useRef<RNText>(null);
  const box = useFindable(NAME, question, () => readFrom(there));
  const { showField } = usePage();
  useEffect(() => showField(NAME, question), [showField, question]);
  return (
    <View ref={box} collapsable={false}>
      <Card style={styles.card}>
        <Text strong>{question}</Text>
        {problem === question ? null : <Problem text={problem} />}
        <View>
          <Text ref={there} variant="bodySmall" emphasis="secondary">
            {t("en", "journal.edit.changed.there")}
          </Text>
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
    </View>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s3 } });
