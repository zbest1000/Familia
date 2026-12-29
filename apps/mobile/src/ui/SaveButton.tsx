import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { StyleSheet } from "react-native";

import { Button } from "./Button";
import { Heading } from "./Heading";
import { Problem } from "./states";

import type { Form } from "../lib/use-form";

/**
 * The end of a form: what is wrong with it, and the button that saves it. If the form was saved
 * before and says something else now, it asks whether that is a change or another one instead.
 */
export function SaveButton({
  form: { busy, problem, savedAlready, submit },
  label,
}: {
  form: Pick<Form<object>, "busy" | "problem" | "savedAlready" | "submit">;
  label: string;
}) {
  if (!savedAlready) {
    return (
      <>
        <Problem text={problem} />
        <Button label={label} busy={busy} onPress={() => void submit()} />
      </>
    );
  }
  const { change, another } = savedAlready;
  const question = t("en", "form.savedAlready");
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "form.savedAlready.title")}</Heading>
      <Text>{question}</Text>
      {problem === question ? null : <Problem text={problem} />}
      {change ? (
        <Button
          label={t("en", "form.savedAlready.change")}
          busy={busy}
          onPress={() => void change()}
        />
      ) : null}
      <Button
        look="second"
        label={t("en", "form.savedAlready.another")}
        disabled={busy}
        onPress={() => void another()}
      />
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s3 } });
