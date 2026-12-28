"use client";

import { type CopyKey, t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { type ReactNode, useRef } from "react";

import { Field, type FieldProblem } from "@/lib/field";

import type { None, Typed } from "@/lib/health/form";

const LINK_BUTTON = "inline-flex min-h-11 items-center text-left text-sm underline";

/** A small button that looks like a link, for what changes only this form. */
export function TextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={LINK_BUTTON}>
      {children}
    </button>
  );
}

export type Option<V extends string> = { value: V; label: CopyKey };

/** The two answers that give no value. They are different answers, and neither is "no". */
export const NO_VALUE: Option<"unknown" | "declined">[] = [
  { value: "unknown", label: "health.dontKnow" },
  { value: "declined", label: "health.ratherNot" },
];

const ROW = "flex min-h-11 items-center gap-3 py-1 text-sm";

/**
 * One question with one answer. Nothing is chosen until the person chooses, and they can
 * take it back, which radio buttons can't do alone.
 */
export function Choice<V extends string>({
  id,
  question,
  hint,
  options,
  value,
  onChange,
  problem = null,
}: {
  id: string;
  question: CopyKey;
  hint?: CopyKey;
  options: Option<V>[];
  value: V | "";
  /** `byArrow`: an arrow key moved to it, which chooses it although they may only pass. */
  onChange: (value: V | "", byArrow?: boolean) => void;
  /** About one option: its ID is `${id}-${value}`. */
  problem?: FieldProblem | null;
}) {
  const arrow = useRef(false);
  const wrong = problem?.id.startsWith(`${id}-`) ? problem : null;
  return (
    <fieldset className="min-w-0" aria-describedby={hint && `${id}-hint`}>
      <legend className="text-sm font-medium">{t("en", question)}</legend>
      {hint ? (
        <Text id={`${id}-hint`} emphasis="secondary" className="text-sm">
          {t("en", hint)}
        </Text>
      ) : null}
      <div className="mt-1">
        {options.map((option) => (
          <label key={option.value} className={ROW}>
            <input
              type="radio"
              name={id}
              id={`${id}-${option.value}`}
              className="h-5 w-5 shrink-0"
              checked={value === option.value}
              onKeyDown={(e) => (arrow.current = e.key.startsWith("Arrow"))}
              onKeyUp={() => (arrow.current = false)}
              onChange={() => onChange(option.value, arrow.current)}
              aria-describedby={wrong?.id === `${id}-${option.value}` ? `${id}-problem` : undefined}
            />
            {t("en", option.label)}
          </label>
        ))}
      </div>
      {wrong ? (
        <Text id={`${id}-problem`} role="alert" emphasis="error" className="text-sm">
          {wrong.message}
        </Text>
      ) : null}
      {value ? (
        <TextButton
          onClick={() => {
            onChange("");
            // The button goes away, and the keyboard goes on from the first option.
            document.getElementById(`${id}-${options[0]?.value}`)?.focus();
          }}
        >
          {t("en", "health.clear")}
        </TextButton>
      ) : null}
    </fieldset>
  );
}

/** "I don't know" and "I'd rather not say" below something that is typed. Never both. */
export function NoValueBoxes({ none, onChange }: { none: None; onChange: (none: None) => void }) {
  return (
    <div className="flex flex-wrap gap-x-6">
      {NO_VALUE.map(({ value, label }) => (
        <Box
          key={value}
          label={label}
          checked={none === value}
          onChange={(on) => onChange(on ? value : "")}
        />
      ))}
    </div>
  );
}

export function Box({
  id,
  label,
  checked,
  onChange,
}: {
  id?: string;
  label: CopyKey;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className={ROW}>
      <input
        type="checkbox"
        id={id}
        className="h-5 w-5 shrink-0"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {t("en", label)}
    </label>
  );
}

/** Fields that belong to one question, which a screen reader says with each of them. */
export function Question({ title, children }: { title: CopyKey; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium">{t("en", title)}</legend>
      {children}
    </fieldset>
  );
}

/** A detail that is typed, with the two answers in place of it. */
export function TypedField({
  id,
  label,
  hint,
  value,
  onChange,
  problem,
  numeric = false,
}: {
  id: string;
  label: CopyKey;
  hint?: CopyKey;
  value: Typed;
  onChange: (value: Typed) => void;
  problem: FieldProblem | null;
  numeric?: boolean;
}) {
  return (
    <div role="group" aria-labelledby={`${id}-label`}>
      <Field
        id={id}
        label={<span id={`${id}-label`}>{t("en", label)}</span>}
        hint={hint && t("en", hint)}
        autoComplete="off"
        {...(numeric && { inputMode: "numeric" as const })}
        value={value.text}
        onChange={(text) => onChange({ text, none: "" })}
        problem={problem}
      />
      <NoValueBoxes none={value.none} onChange={(none) => onChange({ text: "", none })} />
    </div>
  );
}
