import { t } from "@familia/copy";
import { healthProfileProblem } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useEffect, useRef, type ReactNode } from "react";
import { StyleSheet, View, type Text as RNText } from "react-native";

import { api } from "../../lib/api";
import { useLocale, useMe } from "../../lib/signed-in";
import {
  Card,
  type Form,
  readFrom,
  SaveButton,
  SavedAlready,
  SaveFoot,
  Screen,
  Text,
  useFindable,
  useForm,
  usePage,
} from "../../ui";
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
import type { Measurement, MeasurementKind } from "@familia/domain";
import type { MeasurementInput } from "@familia/sdk";

/** Under which the form of one is kept until it is saved. */
export const draftOf = (id: string) => `measurement:${id}`;

/**
 * The page of the form, for a new one, and to change a saved one. `saved` is null for a new one, and for one that was
 * removed while they typed: that can only be added again.
 *
 * If it was changed somewhere else meanwhile, they keep what they changed, and the rest is as it
 * is there now. Where both changed the same, they see what it says there before they replace it.
 */
export function MeasurementForm({
  id = "new",
  saved,
  kind,
  learn,
  onSaved,
  above,
  below,
}: {
  id?: string;
  saved: Measurement | null;
  /** Takes what a refused change says about the saved one. */
  learn?: (err: unknown) => Promise<Saved<Measurement> | null>;
  /** With what was sent. Null if they changed nothing. */
  onSaved: (sent: MeasurementInput | null) => void;
  /** Which one a new one is at first. */
  kind?: MeasurementKind | undefined;
  /** What else is on the page: before the questions, and after them. */
  above?: ReactNode;
  below?: ReactNode;
}) {
  const { preferredUnits } = useMe();
  const isGone = id !== "new" && saved === null;
  const before = saved
    ? fieldsOf(saved)
    : { ...emptyFields(preferredUnits === "metric" ? "kg" : "lb"), ...(kind && { kind }) };
  /** The form as it is shown, and as it is saved. */
  const now = ({ base, since, both, ...fields }: Edit) =>
    saved ? catchUp({ base, since, both, ...fields }, saved) : { fields, both, clashes: [] };

  const sent = useRef<MeasurementInput | null>(null);
  const send = (fields: Fields) => (sent.current = toSend(fields));
  const form = useForm<Edit>({
    name: draftOf(id),
    start: editOf(before, saved?.updatedAt ?? ""),
    check: (edit) => problemOf(now(edit).fields),
    save: async (edit, { draftId }) => {
      const { fields } = now(edit);
      if (!saved) return api.addMeasurement({ ...send(fields), draftId });
      send(fields);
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
        api.updateMeasurement(savedAs, send(now(edit).fields)),
    }),
    explain: async (err) => {
      const there = await learn?.(err);
      if (there) return there === "gone" ? GONE : CHANGED;
      const isFull = (await healthProfileProblem(err)) === "too_many_entries";
      return isFull ? t("en", "measurements.tooMany") : null;
    },
    onSaved: () => onSaved(sent.current),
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
    form.set({
      ...now(form.now()).fields,
      ...some,
      base: before,
      since: saved?.updatedAt ?? "",
      both,
    });
  // The card below says these, with what is saved there.
  const problem = form.problem === GONE || form.problem === CHANGED ? null : form.problem;
  const isElsewhere = isGone || (isOlder && !isSavedAlready) || clashes.length > 0;

  const label = t("en", isGone ? "form.addAsNew" : "action.save");
  const saving: Form<Edit> = {
    ...form,
    problem,
    // Nothing to send if they changed nothing.
    submit: async (how) => {
      if (!saved || form.isChanged) return form.submit(how);
      onSaved(null);
      return true;
    },
  };

  return (
    <Screen
      head="compact"
      // The kind of a saved one stays: a weight can't become a blood pressure. The fields of the
      // others say it already.
      intro={
        saved && fields.kind === "blood_pressure"
          ? t("en", `measurements.kind.${fields.kind}`)
          : undefined
      }
      // What needs an answer stands in the page, with the button that answers it.
      foot={isElsewhere ? null : <SaveFoot form={saving} label={label} />}
    >
      {above}
      <MeasurementFields
        fields={fields}
        set={set}
        problemOf={form.problemOf}
        disabled={form.busy}
        hasKind={saved !== null}
      />
      {isElsewhere ? (
        <Elsewhere saved={saved} clashes={clashes}>
          {form.savedAlready ? null : <SaveButton form={saving} label={label} />}
        </Elsewhere>
      ) : null}
      <SavedAlready form={saving} />
      {below}
    </Screen>
  );
}

const GONE = t("en", "measurements.gone");
const CHANGED = t("en", "measurements.changedElsewhere");

/**
 * What became of the saved one meanwhile. It is here until they save or take it over. It is below
 * the fields, so that they don't move while someone types, and the page goes there by itself.
 */
function Elsewhere({
  saved,
  clashes,
  children,
}: {
  saved: Measurement | null;
  clashes: Part[];
  /** The button. */
  children: ReactNode;
}) {
  const locale = useLocale();
  const { showField } = usePage();
  const hasClash = saved !== null && clashes.length > 0;
  const says = hasClash ? t("en", "measurements.clash") : saved ? CHANGED : GONE;
  const words = useRef<RNText>(null);
  const box = useFindable(ELSEWHERE, says, () => readFrom(words));
  useEffect(() => showField(ELSEWHERE, says), [showField, says]);
  const there = (part: Part): string => {
    if (!saved) return "";
    if (part === "reading") return valueInWords(saved.reading);
    if (part === "measuredOn") return dayInWords(locale, saved.measuredOn);
    return saved.notes ?? t("en", "measurements.clash.noNote");
  };
  return (
    <View ref={box} collapsable={false}>
      <Card style={styles.card}>
        <Text ref={words} accessibilityRole="alert">
          {says}
        </Text>
        {hasClash
          ? clashes.map((part) => (
              <Text key={part} strong>
                {there(part)}
              </Text>
            ))
          : null}
        {children}
      </Card>
    </View>
  );
}

/** Its name for the page, which no field has. */
const ELSEWHERE = "elsewhere";

const styles = StyleSheet.create({ card: { gap: space.s3 } });
