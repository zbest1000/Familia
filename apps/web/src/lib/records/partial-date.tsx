"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";

import { type DatePart, type DateParts, NO_DATE } from "@/lib/records/dates";

import type { FieldProblem } from "@/lib/field";
import type { CopyKey } from "@familia/copy";

const MONTHS = Array.from({ length: 12 }, (_, month) => ({
  value: String(month + 1),
  name: new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, month, 1)),
  ),
}));

const BOX = "min-h-11 w-full min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm";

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

  const box = (part: DatePart) => ({
    id: `${id}-${part}`,
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    value: value[part],
    className: BOX,
    "aria-invalid": problem?.id === `${id}-${part}` ? (true as const) : undefined,
    "aria-describedby": message ? `${id}-problem` : `${id}-hint`,
    onChange: (e: { target: { value: string } }) => set({ [part]: e.target.value }),
  });
  const column = (part: DatePart, name: CopyKey, field: React.ReactNode) => (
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
        {withTime
          ? column(
              "time",
              "date.time",
              <input
                // A new one when they don't know: half a time would stay in the old one.
                key={String(value.unknown)}
                type="time"
                {...box("time")}
              />,
            )
          : null}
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
