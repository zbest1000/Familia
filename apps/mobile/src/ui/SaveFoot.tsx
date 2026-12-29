import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";

import { Button, type ButtonLook } from "./Button";
import { Signed } from "./field-parts";
import { Heading } from "./Heading";
import { ICONS } from "./Icon";
import { IntoView } from "./IntoView";
import { colors } from "./looks";
import { usePage } from "./page";
import { Foot } from "./Screen";
import { Problem } from "./states";
import { whichField } from "./which-field";

import type { Form } from "../lib/use-form";

/** What they need of a form. An older one doesn't say yet which field is wrong. */
export type Saving = Pick<Form<object>, "busy" | "problem" | "savedAlready" | "submit"> &
  Partial<Pick<Form<object>, "wrong">>;

/**
 * Saves a form with a button that is neither `SaveFoot` nor `SaveButton`, and does what they do. If
 * something in it is wrong, the page goes to that field: it scrolls there, and the keyboard or the
 * screen reader begins there. So it is said once, and not twice. `problem` names that field, for
 * near the button.
 */
export function useSave({ submit, wrong, problem }: Pick<Saving, "submit" | "wrong" | "problem">) {
  const { showField, labelOf } = usePage();
  const [tried, setTried] = useState(0);
  const now = useRef(wrong);
  now.current = wrong;
  useEffect(() => {
    if (tried > 0 && now.current) showField(now.current.name, now.current.problem);
  }, [tried, showField]);
  const field = wrong && (wrong.label ?? labelOf(wrong.name));
  return {
    // Also if nobody knows what the field is called: Save would seem to do nothing.
    problem: wrong ? (field ? whichField(field, wrong.problem) : wrong.problem) : problem,
    save: async () => {
      if (!(await submit({ quietly: true }))) setTried((times) => times + 1);
    },
  };
}

/**
 * The end of a long form, for `foot` of `Screen`: the button that saves it, and above it which
 * field is wrong, or that it could not be saved. It is away while `SavedAlready` asks something.
 */
export function SaveFoot({
  form,
  label,
  disabled = false,
}: {
  form: Saving;
  label: string;
  disabled?: boolean;
}) {
  const { save, problem: words } = useSave(form);
  const { busy, savedAlready, wrong } = form;
  if (savedAlready) return null;
  return (
    <Foot>
      {words ? (
        // The field says all of it, so two lines are enough here.
        <Signed
          variant="bodySmall"
          lines={ICONS.wrong}
          color={colors.alarm}
          text={words}
          most={wrong ? 2 : undefined}
        />
      ) : null}
      <Button
        label={label}
        // Its name stays the same for a screen reader, which hears that it is busy.
        accessibilityLabel={label}
        busy={busy}
        busyLabel={t("en", "form.saving")}
        disabled={disabled}
        onPress={() => void save()}
      />
    </Foot>
  );
}

/**
 * The same at the end of the page itself, for a short form. If the form was saved before and says
 * something else now, it asks whether that is a change or another one instead.
 */
export function SaveButton({
  form,
  label,
  look = "main",
}: {
  form: Saving;
  label: string;
  /** `second` where the page has its main button already, such as for a form in a `Fold`. */
  look?: Extract<ButtonLook, "main" | "second">;
}) {
  const { save } = useSave(form);
  if (form.savedAlready) return <SavedAlready form={form} />;
  return (
    <>
      <Problem text={form.problem} />
      <Button look={look} label={label} busy={form.busy} onPress={() => void save()} />
    </>
  );
}

/**
 * If the form was saved before and says something else now, it asks whether that is a change or
 * another one. For the page of a form with a `SaveFoot`, which is away meanwhile. So the page goes to
 * the question. The form itself reads it aloud.
 */
export function SavedAlready({ form: { busy, problem, savedAlready } }: { form: Saving }) {
  if (!savedAlready) return null;
  const { change, another } = savedAlready;
  const question = t("en", "form.savedAlready");
  return (
    <IntoView>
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
    </IntoView>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s3 } });
