"use client";

import { t } from "@familia/copy";
import { canBeSeen } from "@familia/domain";
import { Text } from "@familia/ui-web";

import type { ChangeEvent, InputHTMLAttributes, ReactNode } from "react";

/** Why a form was not sent. One at a time, below the field that it is about. */
export type FieldProblem = { id: string; message: string };

const BOX =
  "w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "value" | "onChange"> & {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  problem: FieldProblem | null;
  /** For a text of several lines. */
  rows?: number;
};

/** A field with its label, and with what is wrong with it. */
export function Field({ id, label, value, onChange, problem, rows, ...rest }: FieldProps) {
  const message = problem?.id === id ? problem.message : null;
  const shared = {
    id,
    value,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    className: BOX,
    "aria-invalid": message ? true : undefined,
    "aria-describedby": message ? `${id}-problem` : undefined,
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {rows ? <textarea rows={rows} {...shared} /> : <input {...rest} {...shared} />}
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
};

/** The first field that the API would refuse. Its limits count what is left after trimming. */
export function findProblem(fields: Checked[]): FieldProblem | null {
  for (const { id, label, value, limit, needed } of fields) {
    const { length } = value.trim();
    if (needed && !canBeSeen(value)) return { id, message: needed };
    if (length > limit) {
      const name = label.replace(/ \(.*\)$/, "");
      return { id, message: t("en", "form.tooLong", { label: name, limit, length }) };
    }
  }
  return null;
}

/** Takes the person to the field that `problem` is about. */
export const goToProblem = (problem: FieldProblem) => document.getElementById(problem.id)?.focus();
