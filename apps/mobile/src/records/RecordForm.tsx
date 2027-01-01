import { t, type CopyKey } from "@familia/copy";
import {
  dateIn,
  inWords,
  label as labelOf,
  NEEDED,
  textIn,
  type FieldSpec,
  type SavedRecord,
} from "@familia/records";
import { space } from "@familia/tokens";
import { useEffect, useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import {
  Button,
  Card,
  DateField,
  Fold,
  Heading,
  IntoView,
  OneChoice,
  Rows,
  SavedAlready,
  SaveFoot,
  Screen,
  Text,
  TextField,
  usePage,
} from "../ui";
import { colors } from "../ui/looks";

import { Cover } from "./Cover";
import { FromCareTeam } from "./FromCareTeam";
import { groupsOf, summaryIn } from "./groups";
import { SensitiveSwitch } from "./SensitiveSwitch";
import { TimeField, timeOfField } from "./TimeField";
import { useDates } from "./use-dates";
import { useRecordForm, type RecordFormState, type Saved } from "./use-record-form";
import { useFormShown } from "./use-shown";

import type { RecordKind } from "@familia/domain";

/** What stays as it is typed: names, and what is on a label or a lab report. */
const NO_WORDS: ReadonlySet<string> = new Set([
  ...["name", "allergen", "doseText", "lotNumber"],
  ...["prescriber", "pharmacy", "providerName", "facilityName", "location", "performedBy"],
  ...["panel", "value", "unit", "referenceRange", "flag"],
]);

/**
 * The page with the form for a new record or for a saved one. See `useRecordForm` for what it is
 * given. If it is sensitive, it is covered after they left the app, and when an old draft is
 * opened again: then nothing of it is there, also not a summary or the button that saves.
 */
export function RecordForm({
  onDiscarded,
  isFromForm = false,
  above,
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
  /** What to say first, such as that it could not be loaded again. */
  above?: ReactNode;
}) {
  const { kind, id } = about;
  const state = useRecordForm(about);
  const { record, clashes, isGone, switched, busy, first, earlier, notice } = state;
  const { day } = useDates();
  const { isShown, show } = useFormShown({
    isSaved: state.wasSensitive,
    isTyped: switched.on,
    atFirst: isFromForm || !state.isTyped,
  });
  const isNewPage = useRef(true);
  useEffect(() => {
    isNewPage.current = false;
  }, []);
  // The hook stays above, so that the form still hears that it was saved.
  if (!isShown) {
    return (
      <Screen head="own" resetOn="covered">
        <Cover
          title={labelOf(kind, "sensitive")}
          about="phone.records.hidden"
          addedOn={record && day(record.createdAt)}
          onShow={show}
        />
      </Screen>
    );
  }

  function onDiscard() {
    state.discard();
    onDiscarded();
  }
  const form = {
    busy,
    problem: state.problem,
    isUnsure: state.isUnsure,
    wrong: state.wrong,
    savedAlready: first,
  };
  const { open, folds } = groupsOf(kind);
  const isNew = id === null;
  return (
    <Screen
      head="compact"
      resetOn="shown"
      title={t("en", labelOf(kind, isNew ? "add" : "edit"))}
      // eslint-disable-next-line security/detect-object-injection -- one of six names
      intro={t("en", NEEDED[kind])}
      foot={
        // Nothing can be saved before they have chosen.
        clashes.length > 0 ? undefined : (
          <SaveFoot
            form={{ ...form, submit: state.submit }}
            label={t("en", isGone ? "form.addAsNew" : "action.save")}
          />
        )
      }
    >
      {above}
      {notice ? (
        <Notice
          key={notice.key}
          text={notice.text}
          names={notice.names}
          state={state}
          stays={isNewPage.current}
        >
          {isGone ? (
            <Button
              look="second"
              label={t("en", "form.letGo")}
              disabled={busy}
              onPress={onDiscard}
            />
          ) : null}
        </Notice>
      ) : null}
      <Fields fields={open} state={state} isNew={isNew} />
      <Rows>
        {folds.map((fold) => (
          <Folded key={fold.title} {...fold} state={state} isNew={isNew} />
        ))}
      </Rows>
      <SensitiveSwitch
        on={switched.on}
        suggested={switched.suggested}
        disabled={busy}
        onChange={(sensitive) => state.set({ sensitive, chosen: true })}
      />
      {earlier ? (
        <IntoView key="earlier">
          <EarlierChanges {...earlier} busy={busy} problem={state.problem} />
        </IntoView>
      ) : first ? (
        <SavedAlready form={{ ...form, submit: state.submit }} />
      ) : null}
      {state.isTyped && !isGone ? (
        <Button look="quiet" label={t("en", "form.discard")} disabled={busy} onPress={onDiscard} />
      ) : null}
    </Screen>
  );
}

/**
 * What happened to the record while they typed. Where both changed the same, it leads to each
 * field in which they have to choose. It is the same once they have, so that nothing moves.
 */
function Notice({
  text,
  names,
  stays,
  state: { clashes, fields },
  children,
}: {
  text: string;
  names: string[];
  stays: boolean;
  state: RecordFormState;
  children: ReactNode;
}) {
  const { showField } = usePage();
  return (
    <IntoView stays={stays}>
      <Card style={styles.notice}>
        <Text>{text}</Text>
        {fields
          .filter(({ name }) => names.includes(name))
          .map(({ name, label }) => {
            const hint = clashes.includes(name) ? t("en", "form.clash.choose") : undefined;
            return (
              <Button
                key={name}
                look="quiet"
                label={t("en", label)}
                accessibilityHint={hint}
                onPress={() => showField(name, hint ?? t("en", label))}
              />
            );
          })}
        {children}
      </Card>
    </IntoView>
  );
}

/** Some of the fields, with what they can be filled in from and what was changed elsewhere. */
function Fields({
  fields,
  state,
  isNew,
  isAlone = false,
}: {
  fields: FieldSpec[];
  state: RecordFormState;
  isNew: boolean;
  /** Its question is the title of the fold already. */
  isAlone?: boolean;
}) {
  const { record, form, clashes, set, busy } = state;
  return fields.map((field, at) => (
    <View key={field.name} style={styles.field}>
      <OneField
        field={field}
        next={nextOf(fields[at + 1])}
        state={state}
        isNew={isNew}
        hidesLabel={isAlone}
      />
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
  ));
}

/** Where Return goes: to the next field, if that is one to type in. It never jumps over a choice. */
const nextOf = (field: FieldSpec | undefined): string | undefined =>
  field && ["text", "date", "time"].includes(field.type) ? field.name : undefined;

/** Opens by itself if they have typed in it, if something in it is wrong, or if they must choose. */
function Folded({
  title,
  fields,
  state,
  isNew,
}: Parameters<typeof Fields>[0] & { title: CopyKey }) {
  const { locale } = useDates();
  const names = fields.map(({ name }) => name);
  const words = t("en", title);
  const [only, ...others] = fields;
  return (
    <Fold
      title={words}
      summary={summaryIn(fields, state.form, locale)}
      holds={[...names, ...names.map(timeOfField)]}
      mustOpen={names.some(
        (name) =>
          state.changed.includes(name) ||
          state.clashes.includes(name) ||
          state.problemWith(name) !== null,
      )}
    >
      <Fields
        {...{ fields, state, isNew }}
        isAlone={only !== undefined && others.length === 0 && t("en", only.label) === words}
      />
    </Fold>
  );
}

function OneField({
  field,
  next,
  state: { record, form, set, busy, problemWith, wrongPartOf },
  isNew,
  hidesLabel,
}: {
  field: FieldSpec;
  next: string | undefined;
  state: RecordFormState;
  isNew: boolean;
  hidesLabel: boolean;
}) {
  const { hasHalves } = useDates();
  const { name, type } = field;
  const shared = {
    name,
    label: t("en", field.label),
    problem: problemWith(name),
    disabled: busy,
  };
  const hint = field.hint && t("en", field.hint);
  const setText = (value: string) => set((now) => ({ texts: { ...now.texts, [name]: value } }));
  if (type === "date" || type === "time") {
    const date = {
      ...shared,
      value: dateIn(form, name),
      onChange: (value: ReturnType<typeof dateIn>) =>
        set((now) => ({ dates: { ...now.dates, [name]: value } })),
    };
    return type === "time" ? (
      <TimeField {...date} wrongPart={wrongPartOf(name)} hasHalves={hasHalves} />
    ) : (
      <DateField {...date} canBeUnknown />
    );
  }
  if (type === "text") {
    return (
      <TextField
        {...shared}
        hidesLabel={hidesLabel}
        hint={hint}
        next={next}
        isName={NO_WORDS.has(name)}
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
      <Text>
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
  field: { gap: space.s1 },
  notice: { gap: space.s3 },
  clash: {
    gap: space.s2,
    marginTop: space.s3,
    paddingLeft: space.s3,
    borderLeftWidth: 4,
    borderLeftColor: colors.text,
  },
  question: { gap: space.s3 },
});
