"use client";

import { t } from "@familia/copy";
import { canBeSeen } from "@familia/domain";
import { Text } from "@familia/ui-web";

import { isHiddenIn } from "@/lib/names";

import type { ChangeEvent, InputHTMLAttributes, ReactNode } from "react";

/** Why a form was not sent. One at a time, below the field that it is about. */
export type FieldProblem = { id: string; message: string };

const BOX = "min-h-11 w-full min-w-0 rounded-md border border-ink-400 bg-white px-3 py-2 text-base";

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "value" | "onChange"> & {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  problem: FieldProblem | null;
  /** What helps to fill it in, below the label. */
  hint?: string | undefined;
  /** For a text of several lines. */
  rows?: number;
};

/** A field with its label, and with what is wrong with it. */
export function Field({ id, label, value, onChange, problem, hint, rows, ...rest }: FieldProps) {
  return (
    <Labelled id={id} label={label} problem={problem} hint={hint}>
      {(box) => {
        const shared = {
          ...box,
          value,
          onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            onChange(e.target.value),
        };
        if (!rows) return <input {...rest} {...shared} />;
        return (
          <textarea
            rows={rows}
            {...shared}
            // The browser brings only its first line into view, and the bar can cover the rest.
            onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
          />
        );
      }}
    </Labelled>
  );
}

/** The same around a field of another kind. `children` gets what that field needs. */
export function Labelled({
  id,
  label,
  problem,
  hint,
  children,
}: {
  id: string;
  label: ReactNode;
  problem: FieldProblem | null;
  hint?: string | undefined;
  children: (box: {
    id: string;
    className: string;
    "aria-invalid": true | undefined;
    "aria-describedby": string | undefined;
  }) => ReactNode;
}) {
  const message = problem?.id === id ? problem.message : null;
  const about = [hint && `${id}-hint`, message && `${id}-problem`].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {hint ? (
        <Text id={`${id}-hint`} emphasis="secondary" className="text-sm">
          {hint}
        </Text>
      ) : null}
      {children({
        id,
        className: BOX,
        "aria-invalid": message ? true : undefined,
        "aria-describedby": about || undefined,
      })}
      {message ? (
        <Text id={`${id}-problem`} role="alert" emphasis="error" className="text-sm">
          {message}
        </Text>
      ) : null}
    </div>
  );
}

type Checked = {
  id: string;
  /** What the field is called on the page. "(optional)" is not part of it. */
  label: string;
  value: string;
  /** From TEXT_LIMITS. */
  limit: number;
  /** What to say if there is nothing in it that can be seen. */
  needed?: string;
  /** The name of a person or a family, which others see inside sentences. */
  isName?: boolean;
};

/** The first field that the API would refuse. Its limits count what is left after trimming. */
export function findProblem(fields: Checked[]): FieldProblem | null {
  for (const { id, label, value, limit, needed, isName } of fields) {
    const { length } = value.trim();
    if (needed && !canBeSeen(value)) return { id, message: needed };
    if (isName && isHiddenIn(value)) return { id, message: t("en", "name.hidden") };
    if (length > limit) {
      const name = label.replace(/ \(.*\)$/, "");
      return { id, message: t("en", "form.tooLong", { label: name, limit, length }) };
    }
  }
  return null;
}

/** Takes the person to the field that `problem` is about. */
export const goToProblem = (problem: FieldProblem) => document.getElementById(problem.id)?.focus();

/**
 * The first date below `area` that is only half filled in. The browser gives it as empty, so it
 * would be lost without a word.
 */
export function findHalfFilled(area: ParentNode): FieldProblem | null {
  const found = [...area.querySelectorAll("input")].find((input) => input.validity.badInput);
  return found ? { id: found.id, message: t("en", "date.notWhole") } : null;
}
