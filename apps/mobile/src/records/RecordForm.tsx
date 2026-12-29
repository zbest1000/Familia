import { t } from "@familia/copy";
import {
  inWords,
  label as labelOf,
  NEEDED,
  textIn,
  dateIn,
  type FieldSpec,
  type SavedRecord,
} from "@familia/records";
import { ink, space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { Button, Card, DateField, Heading, OneChoice, SaveButton, Text, TextField } from "../ui";

import { Cover } from "./Cover";
import { FromCareTeam } from "./FromCareTeam";
import { SensitiveSwitch } from "./SensitiveSwitch";
import { TimeField } from "./TimeField";
import { useDates } from "./use-dates";
import { useRecordForm, type RecordFormState, type Saved } from "./use-record-form";
import { useFormShown } from "./use-shown";

import type { RecordKind } from "@familia/domain";

/**
 * One form for a new record and for a saved one. See `useRecordForm` for what it is given. If it
 * is sensitive, it is covered after they left the app, and when an old draft is opened again.
 */
export function RecordForm({
  onDiscarded,
  isFromForm = false,
  ...about
}: {
  kind: RecordKind;
  id: string | null;
  loaded: SavedRecord | null;
  onSaved: (saved: Saved) => void;
  onOpen: (id: string) => void;
  /** They threw away what they typed, or let a removed record go. */
  onDiscarded: () => void;
  /** They come from another form, which put what they typed just now into this one. */
  isFromForm?: boolean;
}) {
  const { kind, id } = about;
  const state = useRecordForm(about);
  const { fields, record, form, clashes, isGone, set, switched, busy, message } = state;
  const { day } = useDates();
  const { isShown, show } = useFormShown({
    isSaved: state.wasSensitive,
    isTyped: switched.on,
    atFirst: isFromForm || !state.isTyped,
  });
  // In place of the fields only, so that the form still hears that it was saved.
  if (!isShown) {
    return (
      <Cover
        title={labelOf(kind, "sensitive")}
        about="phone.records.hidden"
        addedOn={record && day(record.createdAt)}
        onShow={show}
      />
    );
  }

  // The form is long, and what is wrong with a field can be far above the button.
  const wrong = fields
    .map(({ name, label }) => ({ label: t("en", label), problem: state.problemWith(name) }))
    .find(({ problem }) => problem !== null);
  const said =
    wrong && clashes.length === 0
      ? t("en", "phone.records.fix", { field: wrong.label, problem: wrong.problem ?? "" })
      : message;

  return (
    <>
      {/* eslint-disable-next-line security/detect-object-injection -- one of six names */}
      <Text emphasis="secondary">{t("en", NEEDED[kind])}</Text>
      <Card style={styles.fields}>
        {fields.map((field) => (
          <View key={field.name} style={styles.field}>
            <OneField field={field} state={state} isNew={id === null} />
            <FromCareTeam
              field={field}
              texts={form.texts}
              disabled={busy}
              onPick={(texts) => set({ texts })}
            />
            {record && clashes.includes(field.name) ? (
              <Clash
                field={field}
                record={record}
                disabled={busy}
                onChoose={(which) => state.choose(field.name, which)}
              />
            ) : null}
          </View>
        ))}
        <SensitiveSwitch
          on={switched.on}
          suggested={switched.suggested}
          disabled={busy}
          onChange={(sensitive) => set({ sensitive, chosen: true })}
        />
      </Card>
      {state.earlier ? (
        <EarlierChanges {...state.earlier} busy={busy} problem={state.message} />
      ) : (
        <SaveButton
          form={{ busy, problem: said, savedAlready: state.first, submit: state.submit }}
          label={t("en", isGone ? "form.addAsNew" : "action.save")}
        />
      )}
      {state.isTyped ? (
        <Button
          look="second"
          label={t("en", isGone ? "form.letGo" : "form.discard")}
          disabled={busy}
          onPress={() => {
            state.discard();
            onDiscarded();
          }}
        />
      ) : null}
    </>
  );
}

function OneField({
  field,
  state: { record, form, set, busy, problemWith },
  isNew,
}: {
  field: FieldSpec;
  state: RecordFormState;
  isNew: boolean;
}) {
  const { hasHalves } = useDates();
  const { name, type } = field;
  const shared = {
    label: t("en", field.label),
    problem: problemWith(name),
    disabled: busy,
  };
  const hint = field.hint && t("en", field.hint);
  const setText = (value: string) => set({ texts: { ...form.texts, [name]: value } });
  if (type === "date" || type === "time") {
    const date = {
      ...shared,
      value: dateIn(form, name),
      onChange: (value: ReturnType<typeof dateIn>) =>
        set({ dates: { ...form.dates, [name]: value } }),
    };
    return type === "time" ? (
      <TimeField {...date} hasHalves={hasHalves} />
    ) : (
      <DateField {...date} canBeUnknown />
    );
  }
  if (type === "text") {
    return (
      <TextField
        {...shared}
        hint={hint}
        autoComplete="off"
        value={textIn(form, name)}
        onChange={setText}
        lines={field.rows ?? 1}
      />
    );
  }
  // For choices that only a source makes. The form shows one if the record has it.
  const savedValue = isNew || !record ? "" : String(Reflect.get(record, name) ?? "");
  const choices = field.choices
    .filter(({ value, onlyIfSaved }) => !onlyIfSaved || value === savedValue)
    .map(({ value, label }) => ({ value, label: t("en", label) }));
  // On the website this is the answer that stands there at first.
  const isUnsaid = type === "status" && savedValue === "unknown" && !textIn(form, name);
  const unsaid = isUnsaid ? t("en", "form.notAnsweredOrNotSure") : undefined;
  return (
    <OneChoice
      {...shared}
      hint={hint ?? unsaid}
      choices={choices}
      value={textIn(form, name) || undefined}
      onChange={(value) => setText(value ?? "")}
    />
  );
}

/** Below a field that was changed here and also somewhere else: what is saved, and the choice. */
function Clash({
  field,
  record,
  disabled,
  onChoose,
}: {
  field: FieldSpec;
  record: SavedRecord;
  disabled: boolean;
  onChoose: (which: "mine" | "saved") => void;
}) {
  const { locale } = useDates();
  const value = inWords(field, record, locale);
  const label = t("en", field.label);
  return (
    <View style={styles.clash}>
      <Text variant="bodySmall">
        {value === null ? t("en", "form.clash.nothing") : t("en", "form.clash.there", { value })}
      </Text>
      {(["mine", "saved"] as const).map((which) => {
        const words = t("en", which === "mine" ? "form.clash.mine" : "form.clash.theirs");
        return (
          <Button
            key={which}
            look="second"
            label={words}
            // There can be several of them.
            accessibilityLabel={`${words}, ${label}`}
            disabled={disabled}
            onPress={() => onChoose(which)}
          />
        );
      })}
    </View>
  );
}

/** After "Change that one", if its own form has changes that aren't saved. */
function EarlierChanges({
  busy,
  problem,
  go,
  replace,
  back,
}: {
  busy: boolean;
  problem: string | null;
  go: () => void;
  replace: () => void;
  back: () => void;
}) {
  return (
    <Card style={styles.question}>
      <Heading>{t("en", "form.twoDrafts.title")}</Heading>
      <Text>{t("en", "form.twoDrafts")}</Text>
      {problem && problem !== t("en", "form.savedAlready") ? <Text>{problem}</Text> : null}
      <Button label={t("en", "form.twoDrafts.earlier")} disabled={busy} onPress={go} />
      <Button look="second" label={t("en", "form.twoDrafts.here")} busy={busy} onPress={replace} />
      <Button look="second" label={t("en", "action.back")} disabled={busy} onPress={back} />
    </Card>
  );
}

const styles = StyleSheet.create({
  fields: { gap: space.s5 },
  field: { gap: space.s1 },
  clash: {
    gap: space.s2,
    marginTop: space.s2,
    paddingLeft: space.s3,
    borderLeftWidth: 4,
    borderLeftColor: ink[900],
  },
  question: { gap: space.s3 },
});
