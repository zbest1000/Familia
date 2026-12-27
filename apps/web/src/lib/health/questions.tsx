"use client";

// The questions of each screen. None saves anything: they only change the draft.

import { type CopyKey, t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { Text } from "@familia/ui-web";
import { type ReactNode, useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";
import { Field, type FieldProblem } from "@/lib/field";
import {
  Box,
  Choice,
  NO_VALUE,
  NoValueBoxes,
  Question,
  TextButton,
  TypedField,
} from "@/lib/health/fields";
import {
  type Draft,
  fittingOrgans,
  type HealthForm,
  isForAnotherSex,
  type MeasureForm,
  MOST,
  NOTHING,
  ORGANS,
  sexOf,
  shownIn,
  suggestedOrgans,
} from "@/lib/health/form";
import { type AnsweringKind, isTheirs, STATEMENT_OF, useHealth } from "@/lib/health/use-health";
import { NO_DATE } from "@/lib/records/dates";
import { label, type SavedRecord } from "@/lib/records/kinds";
import { Marks } from "@/lib/records/marks";
import { PartialDate } from "@/lib/records/partial-date";
import { nameOf } from "@/lib/records/show";

import type { AnswerKey, MeasureUnit, Organ } from "@familia/domain";

export type QuestionsProps = {
  /** What stands in the form: what they changed, and else what is saved. */
  form: HealthForm;
  draft: Draft;
  set: (some: Draft) => void;
  problem: FieldProblem | null;
  /** Opens the form for a record or a relative in place of the questions. */
  open: (what: Opened) => void;
  /** Other buttons are in the same place now, so the second tap of a double tap must not count. */
  settleAgain: () => void;
  /** After a question, if that answer was changed elsewhere too. Its box comes right before. */
  clash: (key: AnswerKey) => ReactNode;
};

/** A form that stands in place of the questions. */
export type Opened =
  /** `changes`: the ID of a saved one. Without it, it is a new one. */
  | { form: "record"; kind: AnsweringKind; slot?: string; name?: string; changes?: string }
  /** Null for a new one. */
  | { form: "relative"; id: string | null };

// ─── 1. The basics ────────────────────────────────────────────────────────

export function Basics({ form, draft, set, problem, clash }: QuestionsProps) {
  const { profile } = useHealth();
  const suggested = suggestedOrgans(draft, profile.answers);
  const { state } = form.organs;
  const ticked = suggested ?? form.organs.value;

  const say = (organs: HealthForm["organs"]) => set({ organs, organsFor: form.sexAtBirth });
  const tick = (organ: Organ, on: boolean) => {
    const value = ORGANS.filter((one) => (one === organ ? on : ticked.includes(one)));
    // Nothing ticked is not the same as "None of these", which they would have to say.
    say({ state: value.length > 0 ? "answered" : "", value });
  };
  const fitting = fittingOrgans(draft, profile.answers);
  const wasKept = isForAnotherSex(draft, profile.answers);
  // The sex at birth was saved before, so nothing is ticked by itself.
  const isOffered = fitting && !suggested && !draft.organs && !profile.answers.organs;

  const isSaved = profile.answers.organs && form.sexAtBirth === sexOf(profile.answers);

  function onFit() {
    if (fitting) say(fitting);
    // The button goes away, and the keyboard goes on from what it ticked.
    document.getElementById(`organ-${ORGANS[0]}`)?.focus();
  }

  return (
    <>
      <Choice
        id="sexAtBirth"
        question="profile.sexAtBirth"
        hint="health.sex.hint"
        options={[
          { value: "female", label: "profile.sexAtBirth.female" },
          { value: "male", label: "profile.sexAtBirth.male" },
          { value: "intersex", label: "profile.sexAtBirth.intersex" },
          ...NO_VALUE,
        ]}
        value={form.sexAtBirth}
        onChange={(sexAtBirth) => set({ sexAtBirth })}
      />
      {clash("sexAtBirth")}
      <Question title="health.organs">
        <Text emphasis="secondary" className="text-sm">
          {t("en", "health.organs.hint")}
        </Text>
        {/* Always there, so that a screen reader says what comes into it. */}
        <Text role="status" className="text-sm font-medium">
          {suggested
            ? t("en", "health.organs.suggested")
            : wasKept
              ? t("en", "health.organs.kept")
              : isOffered
                ? t("en", "health.organs.offer")
                : null}
        </Text>
        {isOffered || (wasKept && fitting) ? (
          <TextButton onClick={onFit}>
            {t("en", isSaved ? "health.organs.useSaved" : "health.organs.fit")}
          </TextButton>
        ) : null}
        {ORGANS.map((organ) => (
          <Box
            key={organ}
            id={`organ-${organ}`}
            label={`health.organ.${organ}`}
            checked={ticked.includes(organ)}
            onChange={(on) => tick(organ, on)}
          />
        ))}
        <Box
          label="health.organs.none"
          checked={state === "answered" && form.organs.value.length === 0}
          onChange={(on) => say({ state: on ? "answered" : "", value: [] })}
        />
        <NoValueBoxes
          none={state === "answered" ? "" : state}
          onChange={(none) => say({ state: none, value: [] })}
        />
      </Question>
      {clash("organs")}
      <Measure
        id="heightCm"
        title="health.height"
        value={form.heightCm}
        other={{ cm: "health.height.toCm", in: "health.height.toIn" }}
        onChange={(heightCm) => set({ heightCm })}
        problem={problem}
      />
      {clash("heightCm")}
      <Measure
        id="weightKg"
        title="health.weight"
        value={form.weightKg}
        other={{ kg: "health.weight.toKg", lb: "health.weight.toLb" }}
        onChange={(weightKg) => set({ weightKg })}
        problem={problem}
      />
      {clash("weightKg")}
    </>
  );
}

const UNIT_LABELS: Record<MeasureUnit, CopyKey> = {
  cm: "health.height.cm",
  in: "health.height.ft",
  kg: "health.weight.kg",
  lb: "health.weight.lb",
};

/**
 * A height or a weight, in the unit that it was typed in, and in the other one if they like.
 * Changing the unit changes nothing that is saved: see `shownIn`.
 */
function Measure({
  id,
  title,
  value,
  other,
  onChange,
  problem,
}: {
  id: string;
  title: CopyKey;
  value: MeasureForm;
  /** What the button says that changes to each unit. */
  other: Partial<Record<MeasureUnit, CopyKey>>;
  onChange: (value: MeasureForm) => void;
  problem: FieldProblem | null;
}) {
  const [chosen, setChosen] = useState<MeasureUnit | null>(null);
  // A problem is about what was typed, so it is shown in the unit of that.
  const unit = problem?.id === id ? value.unit : (chosen ?? value.unit);
  const { a, b } = shownIn(value, unit);
  const [next, change] = Object.entries(other).find(([one]) => one !== unit) as [
    MeasureUnit,
    CopyKey,
  ];
  const type = (some: { a?: string; b?: string }) => {
    setChosen(null);
    onChange({ a, b, ...some, unit, none: "" });
  };
  const shared = { autoComplete: "off", inputMode: "decimal", problem } as const;
  return (
    <Question title={title}>
      <div className="mt-1 flex gap-2">
        <div className="min-w-0 flex-1">
          {/* eslint-disable-next-line security/detect-object-injection -- one of four units */}
          <Field
            id={id}
            label={t("en", UNIT_LABELS[unit])}
            value={a}
            onChange={(text) => type({ a: text })}
            {...shared}
          />
        </div>
        {unit === "in" ? (
          <div className="min-w-0 flex-1">
            <Field
              id={`${id}-inches`}
              label={t("en", "health.height.in")}
              value={b}
              onChange={(text) => type({ b: text })}
              {...shared}
            />
          </div>
        ) : null}
      </div>
      <TextButton onClick={() => setChosen(next)}>{t("en", change)}</TextButton>
      <NoValueBoxes none={value.none} onChange={(none) => onChange({ unit, a: "", b: "", none })} />
    </Question>
  );
}

// ─── 2 to 4. Records, or the statement that there are none ────────────────

export const RecordsOrNone = (kind: AnsweringKind) =>
  function RecordsQuestion({ form, set, problem, open, clash }: QuestionsProps) {
    const { records, all } = useHealth();
    /* eslint-disable security/detect-object-injection -- one of three names */
    const [saved, key] = [records[kind], STATEMENT_OF[kind]];
    const past = all[kind].filter((record) => !saved.includes(record) && isTheirs(record));
    const known = all[kind].map(({ id }) => id);
    /* eslint-enable security/detect-object-injection */
    const add = (
      <button
        type="button"
        onClick={() => open({ form: "record", kind })}
        className={`${SECOND_BUTTON} w-full`}
      >
        {t("en", label(kind, "add"))}
      </button>
    );
    if (saved.length > 0) {
      return (
        <div>
          <p className="text-sm font-medium">{t("en", "health.records.now")}</p>
          <Names kind={kind} records={saved} />
          <Text emphasis="secondary" className="mb-3 text-sm">
            {t("en", "health.records.changeThere")}
          </Text>
          {add}
        </div>
      );
    }
    return (
      <>
        {past.length > 0 ? (
          <div>
            <p className="text-sm font-medium">{t("en", "health.records.past")}</p>
            <Names kind={kind} records={past} />
          </div>
        ) : null}
        <Choice
          id={key}
          question={`health.${kind}.question`}
          options={[
            { value: "yes", label: `health.${kind}.yes` },
            { value: "answered", label: `health.${kind}.none` },
            ...NO_VALUE,
          ]}
          // eslint-disable-next-line security/detect-object-injection -- one of three names
          value={form[key]}
          onChange={(value, byArrow) => {
            set({ [key]: value, ...(value === "yes" && { known }) });
            // Someone who only passes over it with the arrow keys stays here.
            if (value === "yes" && !byArrow) open({ form: "record", kind });
          }}
          problem={problem}
        />
        {clash(key)}
        {add}
      </>
    );
  };

function Names({ kind, records }: { kind: AnsweringKind; records: SavedRecord[] }) {
  return (
    <ul className="my-2 list-disc pl-5 text-sm">
      {records.map((record) => (
        <li key={record.id} className="py-1 [overflow-wrap:anywhere]">
          {isSensitive(record) ? (
            t("en", label(kind, "sensitive"))
          ) : (
            <>
              {nameOf(kind, record)} <Marks kind={kind} record={record} />
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

// ─── 5. Smoking ───────────────────────────────────────────────────────────

export function Smoking({ form, set, problem, clash }: QuestionsProps) {
  const { smoking } = form;
  const change = (some: Partial<HealthForm["smoking"]>) =>
    set({ smoking: { ...smoking, ...some } });
  const { status, perDay, years, stopped, stoppedDeclined } = smoking;
  return (
    <>
      <Choice
        id="smoking"
        question="health.smoking.question"
        options={[
          { value: "never", label: "health.smoking.never" },
          { value: "former", label: "health.smoking.former" },
          { value: "current", label: "health.smoking.current" },
          ...NO_VALUE,
        ]}
        value={status}
        onChange={(value) => change({ status: value })}
      />
      {clash("smoking")}
      {status === "former" || status === "current" ? (
        <>
          <TypedField
            id="perDay"
            label="health.smoking.perDay"
            value={perDay}
            onChange={(value) => change({ perDay: value })}
            problem={problem}
            numeric
          />
          <TypedField
            id="years"
            label="health.smoking.years"
            value={years}
            onChange={(value) => change({ years: value })}
            problem={problem}
            numeric
          />
        </>
      ) : null}
      {status === "former" ? (
        <PartialDate
          id="stopped"
          label={t("en", "health.smoking.stopped")}
          value={stopped}
          onChange={(value) => change({ stopped: value, stoppedDeclined: false })}
          problem={problem}
        >
          <Box
            label="health.ratherNot"
            checked={stoppedDeclined}
            onChange={(on) => change({ stopped: NO_DATE, stoppedDeclined: on })}
          />
        </PartialDate>
      ) : null}
    </>
  );
}

// ─── 6. Cancer and genes ──────────────────────────────────────────────────

const isNamed = (name: string) => (other: string) =>
  other.trim().toLowerCase() === name.trim().toLowerCase();

export function CancerAndGenes({ form, set, problem, open, clash }: QuestionsProps) {
  const { all } = useHealth();
  const { hadCancer, riskGene } = form;
  const { had, which, none } = hadCancer;
  const change = (some: Partial<HealthForm["hadCancer"]>) =>
    set({ hadCancer: { ...hadCancer, ...some } });
  const names = which.map((name) => name.trim()).filter(Boolean);
  // Also those that are over: they may have had this one long ago.
  const conditions = all.conditions.map((record) => nameOf("conditions", record));

  function addAnother() {
    change({ which: [...which, ""] });
    // Once it is there.
    requestAnimationFrame(() => document.getElementById(`cancer-${which.length}`)?.focus());
  }

  return (
    <>
      <Choice
        id="hadCancer"
        question="health.cancer.question"
        options={[
          { value: "yes", label: "health.cancer.yes" },
          { value: "no", label: "health.cancer.no" },
          ...NO_VALUE,
        ]}
        value={had}
        onChange={(value) => change({ had: value })}
      />
      {clash("hadCancer")}
      {had === "yes" ? (
        <Question title="health.cancer.which">
          <div className="flex flex-col gap-3">
            {which.map((name, i) => (
              <Field
                key={i}
                id={`cancer-${i}`}
                label={t("en", i === 0 ? "field.name" : "health.cancer.another")}
                hint={i === 0 ? t("en", "health.cancer.whichHint") : undefined}
                autoComplete="off"
                value={name}
                onChange={(text) =>
                  change({ which: which.map((one, at) => (at === i ? text : one)), none: "" })
                }
                problem={problem}
              />
            ))}
          </div>
          {names.length > 0 && which.length < MOST.cancers ? (
            <TextButton onClick={addAnother}>{t("en", "health.cancer.addAnother")}</TextButton>
          ) : null}
          <NoValueBoxes none={none} onChange={(value) => change({ which: [""], none: value })} />
          {names.length > 0 ? (
            <div className="mt-2 flex flex-col gap-2">
              {[...new Set(names)].map((name) =>
                conditions.some(isNamed(name)) ? (
                  <Text key={name} className="text-sm [overflow-wrap:anywhere]">
                    {t("en", "health.cancer.inConditions", { name })}
                  </Text>
                ) : (
                  <button
                    key={name}
                    type="button"
                    onClick={() =>
                      open({ form: "record", kind: "conditions", slot: `from:${name}`, name })
                    }
                    className={`${SECOND_BUTTON} [overflow-wrap:anywhere]`}
                  >
                    {t("en", "health.cancer.toConditions", { name })}
                  </button>
                ),
              )}
              <Text emphasis="secondary" className="text-sm">
                {t("en", "health.cancer.toConditionsAbout")}
              </Text>
            </div>
          ) : null}
        </Question>
      ) : null}
      <Choice
        id="riskGene"
        question="health.gene.question"
        options={[
          { value: "yes", label: "health.gene.yes" },
          { value: "no", label: "health.gene.no" },
          { value: "unknown", label: "health.gene.unknown" },
          { value: "declined", label: "health.ratherNot" },
        ]}
        value={riskGene.has}
        onChange={(has) =>
          set({ riskGene: { has, which: has === "yes" ? riskGene.which : NOTHING } })
        }
      />
      {clash("riskGene")}
      {riskGene.has === "yes" ? (
        <TypedField
          id="gene"
          label="health.gene.which"
          hint="health.gene.whichHint"
          value={riskGene.which}
          onChange={(value) => set({ riskGene: { ...riskGene, which: value } })}
          problem={problem}
        />
      ) : null}
    </>
  );
}
