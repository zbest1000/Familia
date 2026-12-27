"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";

import { useDates } from "@/lib/dates";
import { type DatePart, type DateParts, hourOf24, NO_DATE } from "@/lib/records/dates";

import type { FieldProblem } from "@/lib/field";
import type { CopyKey } from "@familia/copy";
import type { ReactNode } from "react";

const MONTHS = Array.from({ length: 12 }, (_, month) => ({
  value: String(month + 1),
  name: new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, month, 1)),
  ),
}));

const BOX = "min-h-11 w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

type Column = (part: DatePart, name: CopyKey, field: ReactNode) => ReactNode;
type Box = (part: DatePart) => {
  id: string;
  value: string;
  className: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string;
  onChange: (e: { target: { value: string } }) => void;
};

/**
 * A date of which the person knows a year, a month or the day, or nothing. What they leave
 * empty stays unknown: a year alone is saved as a year. Next to each other they are in the
 * order in which people forget them.
 */
export function PartialDate({
  id,
  label,
  value,
  onChange,
  problem,
  withTime = false,
}: {
  /** Its fields are `${id}-year` and so on. */
  id: string;
  label: string;
  value: DateParts;
  onChange: (value: DateParts) => void;
  problem: FieldProblem | null;
  withTime?: boolean;
}) {
  const message = problem?.id.startsWith(`${id}-`) ? problem.message : null;
  const set = (some: Partial<DateParts>) => onChange({ ...value, ...some, unknown: false });

  const box: Box = (part) => ({
    id: `${id}-${part}`,
    // eslint-disable-next-line security/detect-object-injection -- one of its own names
    value: value[part],
    className: BOX,
    "aria-invalid": problem?.id === `${id}-${part}` ? (true as const) : undefined,
    "aria-describedby": message ? `${id}-problem` : `${id}-hint`,
    onChange: (e: { target: { value: string } }) => set({ [part]: e.target.value }),
  });
  const column: Column = (part, name, field) => (
    <div className="flex min-w-[5.5rem] flex-1 flex-col gap-1">
      <label htmlFor={`${id}-${part}`} className="text-xs text-zinc-600">
        {t("en", name)}
      </label>
      {field}
    </div>
  );

  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium">{label}</legend>
      <Text id={`${id}-hint`} emphasis="secondary" className="text-sm">
        {t("en", "date.hint")}
      </Text>
      <div className="mt-1 flex flex-wrap gap-2">
        {column(
          "year",
          "date.year",
          <input inputMode="numeric" autoComplete="off" maxLength={4} {...box("year")} />,
        )}
        {column(
          "month",
          "date.month",
          <select {...box("month")}>
            <option value="" />
            {MONTHS.map(({ value: month, name }) => (
              <option key={month} value={month}>
                {name}
              </option>
            ))}
          </select>,
        )}
        {column(
          "day",
          "date.day",
          <input inputMode="numeric" autoComplete="off" maxLength={2} {...box("day")} />,
        )}
        {withTime ? <Time value={value} set={set} box={box} column={column} /> : null}
      </div>
      {message ? (
        <Text id={`${id}-problem`} role="alert" emphasis="error" className="mt-1 text-sm">
          {message}
        </Text>
      ) : null}
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0"
          checked={value.unknown}
          onChange={(e) => onChange({ ...NO_DATE, unknown: e.target.checked })}
        />
        {t("en", "date.dontKnow")}
      </label>
    </fieldset>
  );
}

/**
 * The time in fields of its own, on a clock as in the person's country. A browser's own field
 * keeps half a time to itself, so it would be lost with the page.
 */
function Time({
  value,
  set,
  box,
  column,
}: {
  value: DateParts;
  set: (some: Partial<DateParts>) => void;
  box: Box;
  column: Column;
}) {
  const { hasHalves } = useDates();
  const digits = { inputMode: "numeric", autoComplete: "off", maxLength: 2 } as const;
  const inHalves = value.clock === "am" || value.clock === "pm";
  const saved = !hasHalves && inHalves ? hourOf24(value) : null;
  const hour = saved === null ? value.hour : String(saved).padStart(2, "0");
  /** With 24 hours, a saved "11 PM" becomes "23" as soon as they change any of it. */
  const change = (some: { hour?: string; minute?: string }) => {
    if (hasHalves) return set(some);
    const next = { hour, minute: value.minute, ...some };
    set({ ...next, clock: next.hour || next.minute ? "24" : "" });
  };
  return (
    <>
      {column(
        "hour",
        "date.hour",
        <input
          {...digits}
          {...box("hour")}
          value={hour}
          onChange={(e) => change({ hour: e.target.value })}
        />,
      )}
      {column(
        "minute",
        "date.minute",
        <input
          {...digits}
          {...box("minute")}
          onChange={(e) => change({ minute: e.target.value })}
        />,
      )}
      {hasHalves
        ? column(
            "clock",
            "date.half",
            <select {...box("clock")}>
              <option value="" />
              <option value="am">{t("en", "date.am")}</option>
              <option value="pm">{t("en", "date.pm")}</option>
            </select>,
          )
        : null}
    </>
  );
}
