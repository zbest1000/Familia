import { t, type CopyKey } from "@familia/copy";
import {
  isCurrent,
  isDenied,
  type AnswerKey,
  type FamilyCondition,
  type FamilyHistoryEntry,
  type HealthProfile,
  type MeasureUnit,
  type NoneStatement,
  type NoValue,
  type Organ,
  type Relative,
} from "@familia/domain";
import { healthProfileProblem, isNotFound, mayHaveWorked } from "@familia/sdk";
import { Card, Text } from "@familia/ui-mobile";
import { useState, type ReactNode } from "react";
import { View } from "react-native";

import { askAgain } from "../../lib/account";
import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import {
  answerInWords,
  answerValuesOf,
  bmiInWords,
  checkAnswer,
  healthChange,
  inOtherUnit,
  ORGANS,
  QUESTIONS,
  STATEMENTS,
  type AnswerValues,
  type Typed,
} from "../../lib/me/health";
import { useMe } from "../../lib/signed-in";
import { useForm, type Form } from "../../lib/use-form";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  DateField,
  Heading,
  ManyChoices,
  OneChoice,
  Problem,
  SaveButton,
  Screen,
  TextField,
  useBack,
  WhenLoaded,
  type Choice,
} from "../../ui";

import { AskFirst, Known, Said, styles } from "./parts";

/** How many records there are that "I have none" can't stand beside. */
type Records = Record<"allergies" | "medications" | "conditions", number>;
type Health = {
  profile: HealthProfile;
  records: Records;
  /** Whether there are any records of a kind, also those that are over. */
  hasAny: Record<keyof Records, boolean>;
};

type Listed = { status: string; verificationStatus?: string };
const count = (records: Listed[]) => records.filter(isCurrent).length;
/** Not one that a doctor has ruled out. */
const isTheirs = (record: Listed) => !isDenied({ verificationStatus: "", ...record });

/** In how many of the seven groups they said something, as the website counts it. */
export function countAnswered({ profile, hasAny }: Health): number {
  const { answers, familyHistory } = profile;
  // eslint-disable-next-line security/detect-object-injection -- our own names
  const has = (...keys: AnswerKey[]) => keys.some((key) => answers[key] !== undefined);
  return [
    has("sexAtBirth", "organs", "heightCm", "weightKg"),
    hasAny.allergies || has("noAllergies"),
    hasAny.medications || has("noMedications"),
    hasAny.conditions || has("noConditions"),
    has("smoking"),
    has("hadCancer", "riskGene"),
    familyHistory.length > 0 || has("familyHistoryNone"),
  ].filter(Boolean).length;
}

async function loadHealth(): Promise<Health> {
  const [profile, allergies, medications, conditions] = await Promise.all([
    api.getHealthProfile(),
    api.listAllergies(),
    api.listMedications(),
    api.listConditions(),
  ]);
  return {
    profile,
    records: {
      allergies: count(allergies),
      medications: count(medications),
      conditions: count(conditions),
    },
    hasAny: {
      allergies: allergies.some(isTheirs),
      medications: medications.some(isTheirs),
      conditions: conditions.some(isTheirs),
    },
  };
}

/** What someone answered about their health, and a small form for each question. */
export function HealthScreen() {
  const { familyEnabled } = useMe();
  const loaded = useLoad(loadHealth, t("en", "health.loadFailed"));
  return (
    <Screen>
      {loaded.data ? (
        <Text>{t("en", "health.intro", { count: countAnswered(loaded.data) })}</Text>
      ) : null}
      <Text>{t("en", familyEnabled ? "health.onlyYou" : "health.onlyYou.noFamily")}</Text>
      <Text>{t("en", "health.optional")}</Text>
      <WhenLoaded of={loaded}>
        {(health) => <Questions health={health} reload={loaded.reload} />}
      </WhenLoaded>
    </Screen>
  );
}

type Shared = { health: Health; reload: () => Promise<void> };

function Questions(shared: Shared) {
  const { locale } = useDates();
  const { profile, records } = shared.health;
  const bmi = bmiInWords(profile.answers, locale);
  const ask = (key: AnswerKey) => <Question key={key} question={key} {...shared} />;
  return (
    <>
      <Group title="health.basics" why="health.basics.why">
        {ask("sexAtBirth")}
        {ask("organs")}
        {ask("heightCm")}
        {ask("weightKg")}
        <Known name={t("en", "health.bmi")} value={bmi} about={t("en", "health.bmi.about")} />
      </Group>
      <Group title="allergies.title" why="health.allergies.why">
        {records.allergies > 0 ? <FromRecords /> : ask("noAllergies")}
      </Group>
      <Group title="medications.title" why="health.medications.why">
        {records.medications > 0 ? <FromRecords /> : ask("noMedications")}
      </Group>
      <Group title="conditions.title" why="health.conditions.why">
        {records.conditions > 0 ? <FromRecords /> : ask("noConditions")}
      </Group>
      <Group title="health.smoking" why="health.smoking.why">
        {ask("smoking")}
      </Group>
      <Group title="health.cancer" why="health.cancer.why" isSensitive>
        {ask("hadCancer")}
        {ask("riskGene")}
      </Group>
      <Group title="health.relatives" why="health.relatives.why" isSensitive>
        <Relatives {...shared} />
        {ask("familyHistoryNone")}
      </Group>
    </>
  );
}

function Group({
  title,
  why,
  isSensitive = false,
  children,
}: {
  title: CopyKey;
  why: CopyKey;
  /** Hidden until they ask for it: someone may stand beside them. */
  isSensitive?: boolean;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(!isSensitive);
  return (
    <Card style={{ gap: 20 }}>
      <View style={styles.line}>
        <Heading>{t("en", title)}</Heading>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", why)}
        </Text>
      </View>
      {isSensitive ? (
        <>
          {isOpen ? null : <Text>{t("en", "health.hidden")}</Text>}
          <Button
            look="second"
            label={t("en", isOpen ? "health.hide" : "health.show")}
            accessibilityLabel={`${t("en", isOpen ? "health.hide" : "health.show")}: ${t("en", title)}`}
            onPress={() => setIsOpen(!isOpen)}
          />
        </>
      ) : null}
      {isOpen ? children : null}
    </Card>
  );
}

/** The records say more than an answer here could. */
function FromRecords() {
  const go = useGo();
  return (
    <>
      <Text>{t("en", "phone.health.records")}</Text>
      <Button
        look="second"
        label={t("en", "phone.health.toRecords")}
        onPress={() => go.to("Records")}
      />
    </>
  );
}

// ─── One question ───────────────────────────────

function Question({ question, health, reload }: Shared & { question: AnswerKey }) {
  const dates = useDates();
  const { answers, endedAnswers } = health.profile;
  const [isOpen, setIsOpen] = useState(false);
  const [note, setNote] = useState<{ text: string; failed: boolean } | null>(null);
  const rows = answerInWords(question, answers, dates);
  const isAnswered = rows[0]?.value != null;
  const title = t("en", QUESTIONS[question]);

  if (isOpen) {
    return (
      <AnswerForm
        // Another answer came from elsewhere: then what they typed was for the one before.
        key={JSON.stringify(Reflect.get(answers, question) ?? null)}
        question={question}
        health={health}
        onDone={async (next) => {
          setIsOpen(false);
          setNote(next);
          await reload();
        }}
        onCancel={() => setIsOpen(false)}
      />
    );
  }
  const ended = endedAnswers.find((one) => one === question);
  return (
    <View style={styles.gap}>
      {rows.map(({ label, value, about }) => (
        <Known
          key={label}
          name={t("en", label)}
          value={value ?? t("en", "health.notAnswered")}
          about={about}
        />
      ))}
      {note?.failed ? <Problem text={note.text} /> : <Said text={note?.text ?? null} />}
      {ended ? <Ended statement={ended} reload={reload} /> : null}
      <Button
        look="second"
        label={t("en", isAnswered ? "health.change" : "health.answer")}
        accessibilityLabel={`${t("en", isAnswered ? "health.change" : "health.answer")}: ${title}`}
        onPress={() => {
          setNote(null);
          setIsOpen(true);
        }}
      />
    </View>
  );
}

/** "I have none" ended, because a record that came in since says something else. */
function Ended({ statement, reload }: { statement: NoneStatement; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function onSeen() {
    setBusy(true);
    setProblem(null);
    try {
      await api.changeHealthProfile({ endedSeen: [statement] });
      await reload();
    } catch (err) {
      setProblem(whyFailed(err, t("en", "health.endedFailed")));
    }
    setBusy(false);
  }
  return (
    <>
      <Text>
        {/* eslint-disable-next-line security/detect-object-injection -- one of four names */}
        {t("en", "health.ended", { answer: t("en", STATEMENTS[statement]) })}
      </Text>
      <Problem text={problem} />
      <Button
        look="quiet"
        label={t("en", "health.endedOk")}
        busy={busy}
        onPress={() => void onSeen()}
      />
    </>
  );
}

function AnswerForm({
  question,
  health,
  onDone,
  onCancel,
}: {
  question: AnswerKey;
  health: Health;
  onDone: (note: { text: string; failed: boolean }) => Promise<void>;
  onCancel: () => void;
}) {
  const me = useMe();
  const { answers, familyHistory } = health.profile;
  const start = answerValuesOf(question, answers, me.preferredUnits);
  const form = useForm<AnswerValues>({
    // With when it was answered: what was typed over an older answer is never saved over a newer.
    name: `health:${question}:${JSON.stringify(Reflect.get(answers, question) ?? null)}`,
    start,
    check: (values) =>
      JSON.stringify(values) === JSON.stringify(start)
        ? { field: null, message: t("en", "profile.nothingChanged") }
        : checkAnswer(question, values, me.dateOfBirth),
    save: async (values) => {
      await api.changeHealthProfile(healthChange(question, values, answers));
      // It belongs to the account, which the profile shows.
      if (question === "sexAtBirth") await askAgain();
    },
    onSaved: () => {
      const isKept = question === "sexAtBirth" && answers.organs !== undefined;
      const text = [t("en", "phone.savedShort"), isKept && t("en", "phone.health.checkOrgans")];
      void onDone({ text: text.filter(Boolean).join(" "), failed: false });
    },
    explain: async (err) => {
      const why = await healthProfileProblem(err);
      if (why === "impossible") return t("en", "phone.health.smoking.impossible");
      if (why === "not_yet") return t("en", "date.future");
      return why === "changed_since" || why === "has_records" ? OUTDATED[why]() : null;
    },
  });
  const isOutdated =
    form.problem !== null && Object.values(OUTDATED).some((text) => text() === form.problem);

  function onClose() {
    form.discard();
    onCancel();
  }
  // The Back button of Android closes the question, not the screen.
  useBack(() => {
    if (!form.busy) onClose();
    return true;
  });

  return (
    <View style={styles.apart}>
      <Fields question={question} form={form} hasRelatives={familyHistory.length > 0} />
      {isOutdated ? (
        <>
          <Problem text={form.problem} />
          <Button
            label={t("en", "phone.startAgain")}
            onPress={() => {
              form.discard();
              void onDone({ text: t("en", "phone.changedElsewhere"), failed: false });
            }}
          />
        </>
      ) : (
        <SaveButton form={form} label={t("en", "action.save")} />
      )}
      <Button
        look="quiet"
        label={t("en", "action.cancel")}
        disabled={form.busy}
        onPress={onClose}
      />
    </View>
  );
}

/** Nothing can be saved over these. What is saved now has to be looked at first. */
const OUTDATED = {
  changed_since: () => t("en", "health.changedSince"),
  has_records: () => t("en", "health.hasRecords"),
};

// ─── The fields of each question ────────────────

const DONT_KNOW: Choice<string> = { value: "unknown", label: t("en", "health.dontKnow") };
const RATHER_NOT: Choice<string> = { value: "declined", label: t("en", "health.ratherNot") };
const choice = (value: string, label: CopyKey): Choice<string> => ({
  value,
  label: t("en", label),
});

const CHOICES: Partial<Record<AnswerKey, Choice<string>[]>> = {
  sexAtBirth: [
    choice("female", "profile.sexAtBirth.female"),
    choice("male", "profile.sexAtBirth.male"),
    choice("intersex", "profile.sexAtBirth.intersex"),
    DONT_KNOW,
    RATHER_NOT,
  ],
  noAllergies: [choice("answered", "health.allergies.none"), DONT_KNOW, RATHER_NOT],
  noMedications: [choice("answered", "health.medications.none"), DONT_KNOW, RATHER_NOT],
  noConditions: [choice("answered", "health.conditions.none"), DONT_KNOW, RATHER_NOT],
  smoking: [
    choice("never", "health.smoking.never"),
    choice("former", "health.smoking.former"),
    choice("current", "health.smoking.current"),
    RATHER_NOT,
  ],
  hadCancer: [
    choice("yes", "health.cancer.yes"),
    choice("no", "health.cancer.no"),
    DONT_KNOW,
    RATHER_NOT,
  ],
  riskGene: [
    choice("yes", "health.gene.yes"),
    choice("no", "health.gene.no"),
    choice("unknown", "health.gene.unknown"),
    RATHER_NOT,
  ],
  familyHistoryNone: [choice("answered", "health.relatives.none"), DONT_KNOW, RATHER_NOT],
};
/** Beside relatives that are listed, only the others are left to say something about. */
const ABOUT_OTHERS = [
  choice("unknown", "health.relatives.othersUnknown"),
  choice("declined", "health.relatives.othersDeclined"),
];

type FieldsProps = { form: Form<AnswerValues> };

function Fields({
  question,
  form,
  hasRelatives,
}: FieldsProps & { question: AnswerKey; hasRelatives: boolean }) {
  const go = useGo();
  const { values, set, busy } = form;
  if (question === "organs") return <OrganFields form={form} />;
  if (question === "heightCm" || question === "weightKg") {
    return <MeasureFields form={form} isHeight={question === "heightCm"} />;
  }
  const isRecords =
    question === "noAllergies" || question === "noMedications" || question === "noConditions";
  const isOthers = question === "familyHistoryNone" && hasRelatives;
  return (
    <>
      <OneChoice
        label={t("en", isOthers ? "health.relatives.others" : QUESTIONS[question])}
        hint={question === "sexAtBirth" ? t("en", "health.sex.hint") : undefined}
        // eslint-disable-next-line security/detect-object-injection -- one of our own names
        choices={isOthers ? ABOUT_OTHERS : (CHOICES[question] ?? [])}
        value={values.choice}
        onChange={(next) => set({ choice: next ?? null })}
        disabled={busy}
      />
      {isRecords ? (
        <>
          <Text>{t("en", "phone.health.addRecords.how")}</Text>
          <Button
            look="quiet"
            label={t("en", "phone.health.addRecords")}
            disabled={busy}
            onPress={() => go.to("Records")}
          />
        </>
      ) : null}
      {question === "smoking" && (values.choice === "former" || values.choice === "current") ? (
        <SmokingFields form={form} />
      ) : null}
      {question === "hadCancer" && values.choice === "yes" ? (
        <TypedField
          label="health.cancer.which"
          hint="phone.health.cancer.hint"
          lines={3}
          value={values.which}
          onChange={(which) => set({ which })}
          problem={form.problemOf("which")}
          disabled={busy}
        />
      ) : null}
      {question === "riskGene" && values.choice === "yes" ? (
        <TypedField
          label="health.gene.which"
          hint="health.gene.whichHint"
          value={values.which}
          onChange={(which) => set({ which })}
          problem={form.problemOf("which")}
          disabled={busy}
        />
      ) : null}
    </>
  );
}

/** Something that is typed, or one of the two answers without a value. */
function TypedField({
  label,
  hint,
  value,
  onChange,
  problem,
  isNumber = false,
  lines,
  disabled,
}: {
  label: CopyKey;
  hint?: CopyKey;
  value: Typed;
  onChange: (value: Typed) => void;
  problem?: string | null;
  isNumber?: boolean;
  lines?: number;
  disabled: boolean;
}) {
  return (
    <View style={styles.gap}>
      <TextField
        label={t("en", label)}
        {...(hint && { hint: t("en", hint) })}
        {...(lines && { lines })}
        {...(isNumber && { inputMode: "numeric" as const })}
        value={value.text}
        onChange={(text) => onChange({ text, none: null })}
        problem={problem ?? null}
        disabled={disabled}
      />
      <NoAnswer
        label={label}
        value={value.none}
        onChange={(none) => onChange({ text: none ? "" : value.text, none })}
        disabled={disabled}
      />
    </View>
  );
}

function NoAnswer({
  label,
  value,
  onChange,
  disabled,
}: {
  label: CopyKey;
  value: NoValue | null;
  onChange: (value: NoValue | null) => void;
  disabled: boolean;
}) {
  return (
    <OneChoice<string>
      label={t("en", label)}
      hidesLabel
      choices={[DONT_KNOW, RATHER_NOT]}
      value={value}
      onChange={(next) => onChange((next as NoValue | undefined) ?? null)}
      disabled={disabled}
    />
  );
}

const isNone = (value: string | null): value is NoValue =>
  value === "unknown" || value === "declined";

function OrganFields({ form: { values, set, busy } }: FieldsProps) {
  const isAnswered = values.choice === "answered";
  const chosen = isAnswered
    ? values.organs.length > 0
      ? values.organs
      : ["none"]
    : values.choice
      ? [values.choice]
      : [];
  function onChange(next: string[]) {
    const added = next.find((one) => !chosen.includes(one));
    // "None of these" and an organ can't both be right.
    if (added && !ORGANS.some((one) => one === added)) {
      return set({ choice: added === "none" ? "answered" : added, organs: [] });
    }
    const organs: Organ[] = ORGANS.filter((one) => next.includes(one));
    set({ choice: organs.length > 0 ? "answered" : null, organs });
  }
  return (
    <ManyChoices<string>
      label={t("en", "health.organs")}
      hint={t("en", "health.organs.hint")}
      choices={[
        ...ORGANS.map((organ) => choice(organ, `health.organ.${organ}`)),
        choice("none", "health.organs.none"),
        DONT_KNOW,
        RATHER_NOT,
      ]}
      values={chosen}
      onChange={onChange}
      disabled={busy}
    />
  );
}

const UNITS: Record<"height" | "weight", { value: MeasureUnit; label: CopyKey }[]> = {
  height: [
    { value: "cm", label: "health.height.toCm" },
    { value: "in", label: "health.height.toIn" },
  ],
  weight: [
    { value: "kg", label: "health.weight.toKg" },
    { value: "lb", label: "health.weight.toLb" },
  ],
};
const UNIT_LABELS: Record<MeasureUnit, CopyKey> = {
  cm: "health.height.cm",
  in: "health.height.ft",
  kg: "health.weight.kg",
  lb: "health.weight.lb",
};

function MeasureFields({ form, isHeight }: FieldsProps & { isHeight: boolean }) {
  const { values, set, busy } = form;
  const { unit } = values;
  const type = (some: Partial<AnswerValues>) => set({ ...some, choice: null });
  const label = isHeight ? "health.height" : "health.weight";
  return (
    <>
      <OneChoice<MeasureUnit>
        label={t("en", label)}
        needed
        choices={UNITS[isHeight ? "height" : "weight"].map((one) => ({
          value: one.value,
          label: t("en", one.label),
        }))}
        value={unit}
        onChange={(next) => next && set(inOtherUnit(values, next))}
        disabled={busy}
      />
      <TextField
        // eslint-disable-next-line security/detect-object-injection -- one of four units
        label={t("en", UNIT_LABELS[unit])}
        value={values.a}
        onChange={(a) => type({ a })}
        inputMode="decimal"
        problem={form.problemOf("a")}
        disabled={busy}
      />
      {unit === "in" ? (
        <TextField
          label={t("en", "health.height.in")}
          value={values.b}
          onChange={(b) => type({ b })}
          inputMode="decimal"
          disabled={busy}
        />
      ) : null}
      <NoAnswer
        label={label}
        value={isNone(values.choice) ? values.choice : null}
        onChange={(none) => set({ choice: none, ...(none && { a: "", b: "" }) })}
        disabled={busy}
      />
    </>
  );
}

function SmokingFields({ form }: FieldsProps) {
  const { values, set, busy } = form;
  return (
    <>
      <TypedField
        label="health.smoking.perDay"
        isNumber
        value={values.perDay}
        onChange={(perDay) => set({ perDay })}
        problem={form.problemOf("perDay")}
        disabled={busy}
      />
      <TypedField
        label="health.smoking.years"
        isNumber
        value={values.years}
        onChange={(years) => set({ years })}
        problem={form.problemOf("years")}
        disabled={busy}
      />
      {values.choice === "former" ? (
        <>
          <DateField
            label={t("en", "health.smoking.stopped")}
            value={values.stopped}
            onChange={(stopped) => set({ stopped, stoppedDeclined: false })}
            hint={t("en", "date.hint")}
            canBeUnknown
            problem={form.problemOf("stopped")}
            disabled={busy}
          />
          <ManyChoices<string>
            label={t("en", "health.smoking.stopped")}
            hidesLabel
            choices={[RATHER_NOT]}
            values={values.stoppedDeclined ? ["declined"] : []}
            onChange={(on) =>
              set({
                stoppedDeclined: on.length > 0,
                ...(on.length > 0 && {
                  stopped: { ...values.stopped, year: "", month: "", day: "", unknown: false },
                }),
              })
            }
            disabled={busy}
          />
        </>
      ) : null}
    </>
  );
}

// ─── Relatives ──────────────────────────────────

const RELATIVES: Relative[] = [
  ...(["mother", "father", "sister", "brother", "daughter", "son"] as const),
  ...(["parent", "sibling", "child"] as const),
];
const CANCERS: FamilyCondition[] = ["breast", "ovarian", "colorectal"];
const OLDEST = 120;

/** "Mother: Breast cancer", and "Found at age 50". */
export function relativeInWords({ relative, condition, ageAtDiagnosis: age }: FamilyHistoryEntry) {
  const name = [relative, condition].map((one) => t("en", `health.relative.${one}`)).join(": ");
  if (age === null) return { name, age: null };
  if (age === "unknown") return { name, age: t("en", "health.relatives.ageUnknown") };
  if (age === "declined") return { name, age: t("en", "health.relatives.ageDeclined") };
  return { name, age: t("en", "health.relatives.ageValue", { age }) };
}

function Relatives({ health, reload }: Shared) {
  const { familyHistory } = health.profile;
  /** The one that they change, or "new". */
  const [open, setOpen] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  async function onDone(text: string | null) {
    setOpen(null);
    setSaid(text);
    if (text) await reload();
  }
  return (
    <>
      <Text>{t("en", "health.relatives.hint")}</Text>
      <Said text={said} />
      {familyHistory.map((entry) => {
        const { name, age } = relativeInWords(entry);
        if (open === entry.id) return <RelativeForm key={entry.id} entry={entry} onDone={onDone} />;
        return (
          <View key={entry.id} style={styles.gap}>
            <Known name={name} value={age ?? t("en", "health.notAnswered")} />
            <Button
              look="quiet"
              label={t("en", "health.change")}
              accessibilityLabel={t("en", "health.relatives.changeOne", { entry: name })}
              onPress={() => setOpen(entry.id)}
            />
            <AskFirst
              open={t("en", "health.relatives.remove")}
              label={t("en", "health.relatives.removeOne", { entry: name })}
              title={t("en", "health.relatives.removeSure")}
              yes={t("en", "health.relatives.remove")}
              no={t("en", "record.removeNo")}
              why={(err) =>
                whyFailed(
                  err,
                  t(
                    "en",
                    mayHaveWorked(err)
                      ? "health.relatives.removeUnsure"
                      : "health.relatives.removeFailed",
                  ),
                )
              }
              onYes={async () => {
                try {
                  await api.deleteFamilyHistory(entry.id);
                } catch (err) {
                  if (!isNotFound(err)) throw err;
                }
                await onDone(t("en", "health.relatives.removed"));
              }}
            />
          </View>
        );
      })}
      {open === "new" ? (
        <RelativeForm entry={null} onDone={onDone} />
      ) : (
        <Button
          look="second"
          label={t("en", "phone.health.relative.add")}
          onPress={() => {
            setSaid(null);
            setOpen("new");
          }}
        />
      )}
    </>
  );
}

type RelativeValues = {
  relative: Relative | null;
  condition: FamilyCondition | null;
  age: Typed;
};

function RelativeForm({
  entry,
  onDone,
}: {
  entry: FamilyHistoryEntry | null;
  onDone: (said: string | null) => Promise<void>;
}) {
  const age = entry?.ageAtDiagnosis ?? null;
  const form = useForm<RelativeValues>({
    name: `relative:${entry?.id ?? "new"}`,
    start: {
      relative: entry?.relative ?? null,
      condition: entry?.condition ?? null,
      age: typeof age === "number" ? { text: String(age), none: null } : { text: "", none: age },
    },
    check: ({ relative, condition, age: { text } }) => {
      if (!relative) {
        return { field: "relative", message: t("en", "health.relatives.who.needed") };
      }
      if (!condition) {
        return { field: "condition", message: t("en", "health.relatives.which.needed") };
      }
      const number = /^\d{1,3}$/.test(text.trim()) ? Number(text) : 0;
      const isRight = !text.trim() || (number >= 1 && number <= OLDEST);
      return isRight ? null : { field: "age", message: t("en", "phone.health.relative.age.wrong") };
    },
    save: ({ relative, condition, age: { text, none } }, { draftId }) => {
      if (!relative || !condition) throw new Error("check refuses this");
      const all = {
        relative,
        condition,
        ageAtDiagnosis: none ?? (text.trim() ? Number(text) : null),
      };
      return entry
        ? api.updateFamilyHistory(entry.id, all)
        : api.addFamilyHistory({ ...all, draftId });
    },
    onSaved: () => void onDone(t("en", "health.relatives.added")),
    explain: async (err) => {
      if (isNotFound(err)) return t("en", "health.relatives.gone");
      const why = await healthProfileProblem(err);
      if (why === "draft_used") return t("en", "health.relatives.usedDraft");
      return why === "too_many_entries" ? t("en", "health.relatives.tooMany") : null;
    },
  });
  const { values, set, busy } = form;
  function onClose() {
    form.discard();
    void onDone(null);
  }
  useBack(() => {
    if (!busy) onClose();
    return true;
  });
  return (
    <View style={styles.apart}>
      <Heading level={3}>
        {t("en", entry ? "health.relatives.edit" : "health.relatives.add")}
      </Heading>
      <OneChoice<Relative>
        label={t("en", "health.relatives.who")}
        choices={RELATIVES.map((value) => ({ value, label: t("en", `health.relative.${value}`) }))}
        value={values.relative}
        onChange={(relative) => set({ relative: relative ?? null })}
        problem={form.problemOf("relative")}
        disabled={busy}
      />
      <OneChoice<FamilyCondition>
        label={t("en", "health.relatives.which")}
        choices={CANCERS.map((value) => ({ value, label: t("en", `health.relative.${value}`) }))}
        value={values.condition}
        onChange={(condition) => set({ condition: condition ?? null })}
        problem={form.problemOf("condition")}
        disabled={busy}
      />
      <TypedField
        label="health.relatives.age"
        hint="health.relatives.ageHint"
        isNumber
        value={values.age}
        onChange={(next) => set({ age: next })}
        problem={form.problemOf("age")}
        disabled={busy}
      />
      <SaveButton form={form} label={t("en", "action.save")} />
      <Button look="quiet" label={t("en", "action.cancel")} disabled={busy} onPress={onClose} />
    </View>
  );
}
