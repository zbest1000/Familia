import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useRef } from "react";
import { StyleSheet, View, type Text as RNText } from "react-native";

import { Button, Card, IntoView, Problem, readFrom, Text } from "../../ui";

import { inFull } from "./answers";

import type { CheckIn } from "@familia/domain";

/**
 * Asks which one to keep, when what is saved says something else than what they entered. It stands
 * at the end of a long page, so the page goes to it: the button that they pressed is away meanwhile.
 */
export function WhichOne({
  question,
  saved,
  busy,
  problem,
  isUnsure,
  onMine,
  onSaved,
}: {
  question: string;
  saved: CheckIn;
  busy: boolean;
  problem: string | null;
  /** Nobody knows if their choice was saved. That is no mistake, and not red. */
  isUnsure: boolean;
  onMine: () => void;
  onSaved: () => void;
}) {
  const there = useRef<RNText>(null);
  return (
    <IntoView key={question} onThere={() => readFrom(there)}>
      <Card style={styles.card}>
        <Text strong>{question}</Text>
        {problem === question ? null : <Problem text={problem} isUnsure={isUnsure} />}
        <View>
          <Text ref={there} variant="bodySmall" emphasis="secondary">
            {t("en", "journal.edit.changed.there")}
          </Text>
          <Text>{inFull(saved).join("\n")}</Text>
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
    </IntoView>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s3 } });
