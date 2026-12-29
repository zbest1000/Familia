import { t } from "@familia/copy";
import { healthProfileProblem } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useEffect } from "react";
import { StyleSheet } from "react-native";

import { api } from "../../lib/api";
import { useLocale, useMe } from "../../lib/signed-in";
import { Card, SaveButton, Text, useForm } from "../../ui";
import { dayInWords } from "../daily/words";

import {
  catchUp,
  changesIn,
  editOf,
  emptyFields,
  fieldsOf,
  problemOf,
  saysTheSame,
  toSend,
  type Edit,
  type Fields,
  type Part,
} from "./form";
import { MeasurementFields } from "./MeasurementFields";
import { valueInWords } from "./words";

import type { Saved } from "../daily/use-saved";
import type { Measurement } from "@familia/domain";

/** Under which the form of one is kept until it is saved. */
export const draftOf = (id: string) => `measurement:${id}`;

/**
 * For a new one, and to change a saved one. `saved` is null for a new one, and for one that was
 * removed while they typed: that can only be added again.
 *
 * If it was changed somewhere else meanwhile, they keep what they changed, and the rest is as it
 * is there now. Where both changed the same, they see what it says there before they replace it.
 */
export function MeasurementForm({
  id = "new",
  saved,
  learn,
  onSaved,
}: {
  id?: string;
  saved: Measurement | null;
  /** Takes what a refused change says about the saved one. */
  learn?: (err: unknown) => Promise<Saved<Measurement> | null>;
  onSaved: () => void;
}) {
  const { preferredUnits } = useMe();
  const isGone = id !== "new" && saved === null;
  const before = saved ? fieldsOf(saved) : emptyFields(preferredUnits === "metric" ? "kg" : "lb");
  /** The form as it is shown, and as it is saved. */
  const now = ({ base, since, both, ...fields }: Edit) =>
    saved ? catchUp({ base, since, both, ...fields }, saved) : { fields, both, clashes: [] };

  const form = useForm<Edit>({
    name: draftOf(id),
    start: editOf(before, saved?.updatedAt ?? ""),
    check: (edit) => problemOf(now(edit).fields),
    save: async (edit, { draftId }) => {
      const { fields } = now(edit);
      if (!saved) return api.addMeasurement({ ...toSend(fields), draftId });
      try {
        const change = { ...changesIn(fields, before), ifUpdatedAt: saved.updatedAt };
        return await api.updateMeasurement(saved.id, change);
      } catch (err) {
        const there = await learn?.(err);
        // It says so already: their own change, of which the answer was lost.
        const isDone =
          there && there !== "gone" && saysTheSame(catchUp(edit, there).fields, fieldsOf(there));
        if (isDone) return there;
        throw err;
      }
    },
    // Only a new one can have been saved before without an answer.
    ...(!saved && {
      update: (savedAs: string, edit: Edit) =>
        api.updateMeasurement(savedAs, toSend(now(edit).fields)),
    }),
    explain: async (err) => {
      const there = await learn?.(err);
      if (there) return there === "gone" ? GONE : CHANGED;
      const isFull = (await healthProfileProblem(err)) === "too_many_entries";
      return isFull ? t("en", "measurements.tooMany") : null;
    },
    onSaved,
  });

  const { fields, both, clashes } = now(form.values);
  const isOlder = saved !== null && form.values.since !== saved.updatedAt;
  // Then it was their own change, of which the answer was lost.
  const isSavedAlready = isOlder && saysTheSame(fields, before);
  const { discard } = form;
  useEffect(() => {
    if (isSavedAlready) discard();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `discard` is new each time
  }, [isSavedAlready]);

  const set = (some: Partial<Fields>) =>
    form.set({ ...fields, ...some, base: before, since: saved?.updatedAt ?? "", both });
  // The card below says these, with what is saved there.
  const problem = form.problem === GONE || form.problem === CHANGED ? null : form.problem;
  const isElsewhere = isGone || (isOlder && !isSavedAlready) || clashes.length > 0;

  return (
    <>
      <MeasurementFields
        fields={fields}
        set={set}
        problemOf={form.problemOf}
        disabled={form.busy}
        hasKind={saved !== null}
      />
      {isElsewhere ? <Elsewhere saved={saved} clashes={clashes} /> : null}
      <SaveButton
        form={{
          ...form,
          problem,
          // Nothing to send if they changed nothing.
          submit: async () => {
            if (!saved || form.isChanged) return form.submit();
            onSaved();
            return true;
          },
        }}
        label={t("en", isGone ? "form.addAsNew" : "action.save")}
      />
    </>
  );
}

const GONE = t("en", "measurements.gone");
const CHANGED = t("en", "measurements.changedElsewhere");

/** What became of the saved one meanwhile. It is here until they save or take it over. */
function Elsewhere({ saved, clashes }: { saved: Measurement | null; clashes: Part[] }) {
  const locale = useLocale();
  if (!saved || clashes.length === 0) {
    return (
      <Card>
        <Text accessibilityRole="alert">{saved ? CHANGED : GONE}</Text>
      </Card>
    );
  }
  const { reading, measuredOn, notes } = saved;
  const words: Record<Part, string> = {
    reading: valueInWords(reading),
    measuredOn: dayInWords(locale, measuredOn),
    notes: notes ?? t("en", "measurements.clash.noNote"),
  };
  return (
    <Card style={styles.card}>
      <Text accessibilityRole="alert">{t("en", "measurements.clash")}</Text>
      {clashes.map((part) => (
        <Text key={part} style={styles.there}>
          {/* eslint-disable-next-line security/detect-object-injection -- one of three names */}
          {words[part]}
        </Text>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s2 }, there: { fontWeight: "500" } });
