import { t, type CopyKey } from "@familia/copy";
import {
  isCurrent,
  isDenied,
  type AnswerKey,
  type FamilyCondition,
  type FamilyHistoryEntry,
  type HealthAnswers,
  type HealthProfile,
  type MeasureUnit,
  type NoneStatement,
  type NoValue,
  type Organ,
  type Relative,
} from "@familia/domain";
import { healthProfileProblem, isNotFound, mayHaveWorked } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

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
  partInWords,
  ORGANS,
  QUESTIONS,
  STATEMENTS,
  type AnswerValues,
  type Typed,
} from "../../lib/me/health";
import { countAnswered, type HasAny } from "../../lib/my-health";
import { useMe } from "../../lib/signed-in";
import { useForm, type Form } from "../../lib/use-form";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Add,
  Button,
  colors,
  DateField,
  Heading,
  ManyChoices,
  OneChoice,
  Problem,
  Rows,
  SaveButton,
  Screen,
  Text,
  TextField,
  useBack,
  useLargeText,
  WhenLoaded,
  type Choice,
} from "../../ui";

import {
  AskQuietly,
  CareFold,
  FormTitle,
  useFirstQuestion,
  useHasDraft,
  useWhenLeft,
} from "./care-parts";
import { Known, Said, styles } from "./parts";

/** How many records there are that "I have none" can't stand beside. */
type Records = Record<"allergies" | "medications" | "conditions", number>;
type Health = {
  profile: HealthProfile;
  records: Records;
  hasAny: HasAny;
};

type Listed = { status: string; verificationStatus?: string };
const count = (records: Listed[]) => records.filter(isCurrent).length;
/** Not one that a doctor has ruled out. */
const isTheirs = (record: Listed) => !isDenied({ verificationStatus: "", ...record });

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

/** What someone answered about their health, in seven parts, and a small form for each question. */
export function HealthScreen() {
  const { familyEnabled } = useMe();
  const loaded = useLoad(loadHealth, t("en", "health.loadFailed"));
  const whoSees = t("en", familyEnabled ? "health.onlyYou" : "health.onlyYou.noFamily");
  return (
    <Screen parts intro={`${whoSees} ${t("en", "health.optional")}`}>
      <WhenLoaded of={loaded}>
        {(health) => <Questions health={health} reload={loaded.reload} />}
      </WhenLoaded>
    </Screen>
  );
}

type PartName =
  | "basics"
  | "allergies"
  | "medications"
  | "conditions"
  | "smoking"
  | "cancer"
  | "relatives";
type PartOf = {
  title: CopyKey;
  why: CopyKey;
  questions: AnswerKey[];
  /** Records that say more than an answer here could. */
  records?: keyof Records;
};
const PARTS: Record<PartName, PartOf> = {
  basics: {
    title: "health.basics",
    why: "health.basics.why",
    questions: ["sexAtBirth", "organs", "heightCm", "weightKg"],
  },
  allergies: {
    title: "allergies.title",
    why: "health.allergies.why",
    questions: ["noAllergies"],
    records: "allergies",
  },
  medications: {
    title: "medications.title",
    why: "health.medications.why",
    questions: ["noMedications"],
    records: "medications",
  },
  conditions: {
    title: "conditions.title",
    why: "health.conditions.why",
    questions: ["noConditions"],
    records: "conditions",
  },
  smoking: { title: "health.smoking", why: "health.smoking.why", questions: ["smoking"] },
  cancer: {
    title: "health.cancer",
    why: "health.cancer.why",
    questions: ["hadCancer", "riskGene"],
  },
  relatives: {
    title: "health.relatives",
    why: "health.relatives.why",
    questions: ["familyHistoryNone"],
  },
};
const OPEN_ONES = ["basics", "allergies", "medications", "conditions", "smoking"] as const;
/** Covered until they ask for it: someone may stand beside them. */
const SENSITIVE_ONES = ["cancer", "relatives"] as const;
const isSensitive = (part: PartName | null) => SENSITIVE_ONES.some((one) => one === part);

/** The form that is open: a question, a relative, or a new one. There is one at a time. */
type Asked = AnswerKey | `relative:${string}` | null;
type Shared = {
  health: Health;
  reload: () => Promise<void>;
  asked: Asked;
  setAsked: (asked: Asked) => void;
};

/** With when it was answered: what was typed over an older answer is never saved over a newer. */
const draftOf = (question: AnswerKey, answers: HealthAnswers) =>
  `health:${question}:${JSON.stringify(Reflect.get(answers, question) ?? null)}`;

function Questions({ health, reload }: Pick<Shared, "health" | "reload">) {
  const { profile, records } = health;
  const { answers } = profile;
  const dates = useDates();
  const hasDraft = useHasDraft();
  const begun = ({ questions }: PartOf): AnswerKey | null =>
    questions.find((question) => hasDraft(draftOf(question, answers))) ?? null;
  // What they had begun is there again, but nothing sensitive before they ask for it.
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const [first] = useState(() => OPEN_ONES.find((part) => begun(PARTS[part])) ?? "basics");
  const [open, setOpen] = useState<PartName | null>(first);
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const [asked, setAsked] = useState<Asked>(() => begun(PARTS[first]));
  /** One closed when another one opened, so the page moved. */
  const [hasMoved, setMoved] = useState(false);
  const shared: Shared = { health, reload, asked, setAsked };

  function show(part: PartName | null, question?: AnswerKey) {
    setMoved(open !== null);
    setOpen(part);
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    setAsked(question ?? (part && begun(PARTS[part])));
  }
  useWhenLeft(() => {
    if (isSensitive(open)) show(null);
  });

  const isFromRecords = ({ records: kind }: PartOf) =>
    // eslint-disable-next-line security/detect-object-injection -- one of three names
    kind !== undefined && records[kind] > 0;

  function noteOf(name: PartName): string {
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    const part = PARTS[name];
    const hasEnded = profile.endedAnswers.some((one) => part.questions.includes(one));
    if (isSensitive(name)) return t("en", hasEnded ? "health.endedHidden" : "health.hidden");
    if (isFromRecords(part)) return t("en", "phone.health.records");
    if (hasEnded) return t("en", "health.endedOpen");
    return partInWords(part.questions, answers, dates) ?? t("en", "health.notAnswered");
  }

  function line(name: PartName) {
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    const part = PARTS[name];
    const [question, ...others] = part.questions;
    const title = t("en", part.title);
    const isOpen = open === name;
    const isHidden = isSensitive(name);
    // The one question of a part can be answered at once.
    const canAnswer =
      question !== undefined &&
      others.length === 0 &&
      !isHidden &&
      !isFromRecords(part) &&
      Reflect.get(answers, question) === undefined;
    return (
      <CareFold
        key={name}
        title={title}
        note={noteOf(name)}
        {...(isHidden && {
          kind: "covered" as const,
          label: `${t("en", isOpen ? "health.hide" : "health.show")}: ${title}`,
        })}
        beside={
          canAnswer ? (
            <Button
              look="quiet"
              label={t("en", "health.answer")}
              // eslint-disable-next-line security/detect-object-injection -- one of our own names
              accessibilityLabel={`${t("en", "health.answer")}: ${t("en", QUESTIONS[question])}`}
              onPress={() => show(name, question)}
            />
          ) : undefined
        }
        isOpen={isOpen}
        onOpen={(next) => show(next ? name : null)}
        comes={hasMoved && asked === null}
      >
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", part.why)}
        </Text>
        {isFromRecords(part) ? (
          <FromRecords />
        ) : (
          <>
            {name === "relatives" ? <Relatives {...shared} /> : null}
            {part.questions.map((one, at) => (
              <View key={one} style={at > 0 || name === "relatives" ? own.next : undefined}>
                <Question question={one} {...shared} />
              </View>
            ))}
            {name === "basics" ? <Bmi answers={answers} /> : null}
          </>
        )}
      </CareFold>
    );
  }

  return (
    <>
      <View style={styles.gap}>
        <Text>{t("en", "health.intro", { count: countAnswered(health) })}</Text>
        <Rows>{OPEN_ONES.map(line)}</Rows>
      </View>
      <Rows>{SENSITIVE_ONES.map(line)}</Rows>
    </>
  );
}

function Bmi({ answers }: { answers: HealthAnswers }) {
  const { locale } = useDates();
  const bmi = bmiInWords(answers, locale);
  if (bmi === null) return null;
  return (
    <View style={own.next}>
      <Known name={t("en", "health.bmi")} value={bmi} about={t("en", "health.bmi.about")} />
    </View>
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

function Question({ question, health, reload, asked, setAsked }: Shared & { question: AnswerKey }) {
  const dates = useDates();
  const isLarge = useLargeText();
  const { answers, endedAnswers } = health.profile;
  const [note, setNote] = useState<string | null>(null);
  const rows = answerInWords(question, answers, dates);
  const isAnswered = rows[0]?.value != null;
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const title = t("en", QUESTIONS[question]);

  if (asked === question) {
    return (
      <AnswerForm
        // Another answer came from elsewhere: then what they typed was for the one before.
        key={JSON.stringify(Reflect.get(answers, question) ?? null)}
        question={question}
        health={health}
        onDone={async (next) => {
          setAsked(null);
          setNote(next);
          await reload();
        }}
        onCancel={() => setAsked(null)}
      />
    );
  }
  const ended = endedAnswers.find((one) => one === question);
  return (
    <View style={styles.gap}>
      <View style={isLarge ? undefined : own.beside}>
        <View style={[own.answers, !isLarge && own.words]}>
          {rows.map(({ label, value, about }) => (
            <View key={label} accessible>
              <Text variant="bodySmall" emphasis="secondary">
                {t("en", label)}
              </Text>
              <Text
                variant={value === null ? "body" : "value"}
                emphasis={value === null ? "secondary" : "primary"}
              >
                {value ?? t("en", "health.notAnswered")}
              </Text>
              {about ? (
                <Text variant="bodySmall" emphasis="secondary">
                  {about}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
        <Button
          look="quiet"
          label={t("en", isAnswered ? "health.change" : "health.answer")}
          accessibilityLabel={`${t("en", isAnswered ? "health.change" : "health.answer")}: ${title}`}
          onPress={() => {
            setNote(null);
            setAsked(question);
          }}
        />
      </View>
      <Said text={note} />
      {ended ? <Ended statement={ended} reload={reload} /> : null}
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
  onDone: (note: string) => Promise<void>;
  onCancel: () => void;
}) {
  const me = useMe();
  const { answers, familyHistory } = health.profile;
  const start = answerValuesOf(question, answers, me.preferredUnits);
  const form = useForm<AnswerValues>({
    name: draftOf(question, answers),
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
      void onDone(text.filter(Boolean).join(" "));
    },
    explain: async (err) => {
      const why = await healthProfileProblem(err);
      if (why === "impossible") return t("en", "phone.health.smoking.impossible");
      if (why === "not_yet") return t("en", "date.future");
      return why === "changed_since" || why === "has_records" ? OUTDATED[why]() : null;
    },
  });
  const isMeasure = question === "heightCm" || question === "weightKg";
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  useFirstQuestion(isMeasure ? "a" : "choice", t("en", QUESTIONS[question]));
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
    <View style={own.form}>
      <Fields question={question} form={form} hasRelatives={familyHistory.length > 0} />
      {isOutdated ? (
        <>
          <Problem text={form.problem} />
          <Button
            label={t("en", "phone.startAgain")}
            onPress={() => {
              form.discard();
              void onDone(t("en", "phone.changedElsewhere"));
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
        name="choice"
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
          name="which"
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
          name="which"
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
  name,
  label,
  hint,
  value,
  onChange,
  problem,
  isNumber = false,
  lines,
  disabled,
}: {
  /** As in `check` of the form. */
  name: string;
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
        name={name}
        label={t("en", label)}
        {...(hint && { hint: t("en", hint) })}
        {...(lines && { lines })}
        {...(isNumber && { inputMode: "numeric" as const, maxLength: 4 })}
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
      name="choice"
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

/** The other unit, and the words that change to it. */
const OTHER_UNIT: Record<MeasureUnit, { unit: MeasureUnit; label: CopyKey }> = {
  cm: { unit: "in", label: "health.height.toIn" },
  in: { unit: "cm", label: "health.height.toCm" },
  kg: { unit: "lb", label: "health.weight.toLb" },
  lb: { unit: "kg", label: "health.weight.toKg" },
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
  // eslint-disable-next-line security/detect-object-injection -- one of four units
  const other = OTHER_UNIT[unit];
  return (
    <>
      <View style={styles.gap}>
        <Heading level={3}>{t("en", label)}</Heading>
        <View style={own.fields}>
          <View style={own.field}>
            <TextField
              name="a"
              // eslint-disable-next-line security/detect-object-injection -- one of four units
              label={t("en", UNIT_LABELS[unit])}
              value={values.a}
              onChange={(a) => type({ a })}
              inputMode="decimal"
              {...(unit === "in" && { next: "b" })}
              problem={form.problemOf("a")}
              disabled={busy}
            />
          </View>
          {unit === "in" ? (
            <View style={own.field}>
              <TextField
                name="b"
                label={t("en", "health.height.in")}
                value={values.b}
                onChange={(b) => type({ b })}
                inputMode="decimal"
                disabled={busy}
              />
            </View>
          ) : null}
        </View>
        <Button
          look="quiet"
          label={t("en", other.label)}
          disabled={busy}
          onPress={() => set(inOtherUnit(values, other.unit))}
        />
      </View>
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
        name="perDay"
        label="health.smoking.perDay"
        isNumber
        value={values.perDay}
        onChange={(perDay) => set({ perDay })}
        problem={form.problemOf("perDay")}
        disabled={busy}
      />
      <TypedField
        name="years"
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
            name="stopped"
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

function Relatives({ health, reload, asked, setAsked }: Shared) {
  const { familyHistory } = health.profile;
  const [said, setSaid] = useState<string | null>(null);
  async function onDone(text: string | null) {
    setAsked(null);
    setSaid(text);
    if (text) await reload();
  }
  // The list, without the form. What they typed in it is kept.
  const onLook = () => {
    setAsked(null);
    void reload();
  };
  const open = (which: string) => {
    setSaid(null);
    setAsked(`relative:${which}`);
  };
  return (
    <>
      <Text>{t("en", "health.relatives.hint")}</Text>
      <Said text={said} />
      {familyHistory.length > 0 ? (
        <View>
          {familyHistory.map((entry) => (
            <View key={entry.id} style={own.relative}>
              {asked === `relative:${entry.id}` ? (
                <RelativeForm entry={entry} onDone={onDone} onLook={onLook} />
              ) : (
                <OneRelative entry={entry} onChange={() => open(entry.id)} />
              )}
            </View>
          ))}
        </View>
      ) : null}
      {asked === "relative:new" ? (
        <RelativeForm entry={null} onDone={onDone} onLook={onLook} />
      ) : (
        <Add
          label={t("en", "phone.ui.add")}
          name={t("en", "phone.health.relative.add")}
          onPress={() => open("new")}
        />
      )}
    </>
  );
}

function OneRelative({ entry, onChange }: { entry: FamilyHistoryEntry; onChange: () => void }) {
  const isLarge = useLargeText();
  const { name, age } = relativeInWords(entry);
  return (
    <View style={isLarge ? undefined : own.beside}>
      <View accessible style={isLarge ? undefined : own.words}>
        <Text strong>{name}</Text>
        {age ? (
          <Text variant="bodySmall" emphasis="secondary">
            {age}
          </Text>
        ) : null}
      </View>
      <Button
        look="quiet"
        label={t("en", "health.change")}
        accessibilityLabel={t("en", "health.relatives.changeOne", { entry: name })}
        onPress={onChange}
      />
    </View>
  );
}

/** At the end of the form of one relative. */
function RemoveRelative({
  entry,
  disabled,
  onRemoved,
  onLook,
}: {
  entry: FamilyHistoryEntry;
  disabled: boolean;
  onRemoved: () => void;
  /** Nobody knows whether it was removed, and they want to see. */
  onLook: () => void;
}) {
  const { name } = relativeInWords(entry);
  return (
    <AskQuietly
      open={t("en", "health.relatives.remove")}
      label={t("en", "health.relatives.removeOne", { entry: name })}
      title={t("en", "health.relatives.removeSure")}
      yes={t("en", "health.relatives.remove")}
      no={t("en", "record.removeNo")}
      disabled={disabled}
      why={(err) =>
        whyFailed(
          err,
          t(
            "en",
            mayHaveWorked(err) ? "health.relatives.removeUnsure" : "health.relatives.removeFailed",
          ),
        )
      }
      again={(err) =>
        mayHaveWorked(err) ? { label: t("en", "record.lookAgain"), onPress: onLook } : undefined
      }
      onYes={async () => {
        try {
          await api.deleteFamilyHistory(entry.id);
        } catch (err) {
          if (!isNotFound(err)) throw err;
        }
        onRemoved();
      }}
    />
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
  onLook,
}: {
  entry: FamilyHistoryEntry | null;
  /** To see whether it is still there. */
  onLook: () => void;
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
    <View style={own.form}>
      <FormTitle>{t("en", entry ? "health.relatives.edit" : "health.relatives.add")}</FormTitle>
      <OneChoice<Relative>
        name="relative"
        label={t("en", "health.relatives.who")}
        choices={RELATIVES.map((value) => ({ value, label: t("en", `health.relative.${value}`) }))}
        value={values.relative}
        onChange={(relative) => set({ relative: relative ?? null })}
        problem={form.problemOf("relative")}
        disabled={busy}
      />
      <OneChoice<FamilyCondition>
        name="condition"
        label={t("en", "health.relatives.which")}
        choices={CANCERS.map((value) => ({ value, label: t("en", `health.relative.${value}`) }))}
        value={values.condition}
        onChange={(condition) => set({ condition: condition ?? null })}
        problem={form.problemOf("condition")}
        disabled={busy}
      />
      <TypedField
        name="age"
        label="health.relatives.age"
        hint="health.relatives.ageHint"
        isNumber
        value={values.age}
        onChange={(next) => set({ age: next })}
        problem={form.problemOf("age")}
        disabled={busy}
      />
      <SaveButton form={form} label={t("en", "action.save")} />
      <View style={styles.buttons}>
        <Button look="quiet" label={t("en", "action.cancel")} disabled={busy} onPress={onClose} />
        {entry ? (
          <RemoveRelative
            entry={entry}
            disabled={busy}
            onLook={onLook}
            onRemoved={() => {
              form.discard();
              void onDone(t("en", "health.relatives.removed"));
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const own = StyleSheet.create({
  /** The next question of the same part. */
  next: { borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: space.s3 },
  beside: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  words: { flex: 1 },
  answers: { gap: space.s3 },
  form: { gap: space.s5 },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
  // Feet and inches stand beside each other, until the text is too large for that.
  field: { flexGrow: 1, flexBasis: 120 },
  relative: { paddingVertical: space.s2, borderBottomWidth: 1, borderBottomColor: colors.hairline },
});
