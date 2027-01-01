import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet } from "react-native";

import { Button, Card, Problem, Text, useSave } from "../../../ui";

import type { Form } from "../../../lib/use-form";

/**
 * What they fill in was changed somewhere else meanwhile, and only they know which one is right.
 * It stands at the top of the page, and there is no `SaveFoot` until it is answered.
 */
export function Clash({
  text,
  theirs,
  form,
  save: label,
  onTheirs,
}: {
  text: string;
  /** What is saved now, in words. */
  theirs: string;
  form: Pick<Form<object>, "busy" | "problem" | "isUnsure" | "wrong" | "submit">;
  save: string;
  onTheirs: () => void;
}) {
  const { busy } = form;
  const { problem, save } = useSave(form);
  return (
    <Card style={styles.card}>
      <Text>{text}</Text>
      <Text strong>
        {theirs ? t("en", "form.clash.there", { value: theirs }) : t("en", "form.clash.nothing")}
      </Text>
      {/* Only something new, such as that saving failed again. */}
      <Problem text={problem === text ? null : problem} isUnsure={form.isUnsure} />
      <Button label={label} busy={busy} onPress={() => void save()} />
      <Button
        look="second"
        label={t("en", "form.clash.theirs")}
        disabled={busy}
        onPress={onTheirs}
      />
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s3 } });
