"use client";

import { type CopyKey, t } from "@familia/copy";
import {
  type CycleDay,
  type CycleEstimate,
  isPeriodDay,
  isWithinDays,
  shiftMonth,
  weeksOfMonth,
} from "@familia/domain";
import { Heading } from "@familia/ui-web";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useDayInWords } from "@/lib/cycle/estimates";
import { useDates } from "@/lib/dates";
import { Icon } from "@/lib/record-looks";

/** The day that a week starts with there. 0 is Sunday. */
function weekStartOf(locale: string): number {
  type WeekInfo = { firstDay: number };
  // Not every browser knows it yet.
  const known = new Intl.Locale(locale) as Intl.Locale & {
    getWeekInfo?: () => WeekInfo;
    weekInfo?: WeekInfo;
  };
  const info = known.getWeekInfo?.() ?? known.weekInfo;
  if (info) return info.firstDay % 7;
  return ["US", "CA", "MX", "BR", "JP", "IN"].includes(known.region ?? "") ? 0 : 1;
}

/** Whole class names, because Tailwind looks for them in the text of this file. */
const LOOKS = {
  period: "bg-kind-conditions-deep text-white",
  // Drawn differently, and not only in another color.
  estimatedPeriod: "border-2 border-dashed border-kind-conditions-deep",
  // The soft green alone can hardly be seen on white.
  fertile: "border border-kind-visits-deep bg-kind-visits-soft",
  // Of the two borders, the dashed one.
  both: "border-2 border-dashed border-kind-conditions-deep bg-kind-visits-soft",
};
type Look = Exclude<keyof typeof LOOKS, "both">;

const classOf = (looks: readonly Look[]): string => {
  const [look] = looks;
  if (!look) return "";
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  return looks.length > 1 ? LOOKS.both : LOOKS[look];
};

/** What one day shows. What the person entered always wins over an estimate. */
function looksOf(day: string, entry: CycleDay | undefined, estimate: CycleEstimate | null): Look[] {
  if (entry && isPeriodDay(entry)) return ["period"];
  if (!estimate || estimate.isOver) return [];
  const isEstimated = !entry?.bleeding && isWithinDays(day, estimate.period);
  return [
    ...(isEstimated ? (["estimatedPeriod"] as const) : []),
    ...(isWithinDays(day, estimate.fertile) ? (["fertile"] as const) : []),
  ];
}

const Dot = () => <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-current" />;

/**
 * A month as a table, so that a screen reader can say the day of the week. Days to come can't
 * be chosen: nobody knows yet how they will be.
 */
export function Month({
  month,
  onMonth,
  today,
  days,
  estimate,
  unsaved,
  chosen,
  onChoose,
}: {
  month: string;
  onMonth: (month: string) => void;
  today: string;
  days: readonly CycleDay[];
  /** With `fertile` only where that may be shown. */
  estimate: CycleEstimate | null;
  /** The dates with something that is not saved. */
  unsaved: readonly string[];
  chosen: string;
  onChoose: (day: string) => void;
}) {
  const { locale } = useDates();
  const inWords = useDayInWords();
  const start = weekStartOf(locale);
  const weeks = weeksOfMonth(month, start);
  const entries = new Map(days.map((day) => [day.date, day]));
  const inUtc = (options: Intl.DateTimeFormatOptions) => {
    const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
    return (day: string) => format.format(new Date(`${day}T00:00:00.000Z`));
  };
  const title = inUtc({ month: "long", year: "numeric" })(`${month}-01`);
  const [short, long] = [inUtc({ weekday: "narrow" }), inUtc({ weekday: "long" })];
  // 4 January 1970 was a Sunday.
  const weekdays = Array.from(
    { length: 7 },
    (_, i) => `1970-01-${String(4 + start + i).padStart(2, "0")}`,
  );

  const cell = (day: string) => {
    const entry = entries.get(day);
    const looks = looksOf(day, entry, estimate);
    const isUnsaved = unsaved.includes(day);
    const marks: CopyKey[] = [
      ...(day === today ? (["cycle.mark.today"] as const) : []),
      ...looks.map((look) => `cycle.mark.${look}` as const),
      ...(entry && !looks.includes("period") ? (["cycle.mark.entry"] as const) : []),
      ...(isUnsaved ? (["cycle.mark.unsaved"] as const) : []),
    ];
    const inside = (
      <>
        <span className="sr-only">
          {[inWords(day), ...marks.map((mark) => t("en", mark))].join(", ")}
        </span>
        <span aria-hidden="true" className={day === today ? "font-bold underline" : ""}>
          {Number(day.slice(8))}
        </span>
        <span aria-hidden="true" className="flex h-[6px] items-center gap-[3px]">
          {entry && !looks.includes("period") ? <Dot /> : null}
        </span>
      </>
    );
    const look = `m-[1px] flex min-h-[52px] flex-col items-center justify-center rounded-xl ${classOf(looks)}`;
    if (day > today) return <div className={`${look} text-ink-700`}>{inside}</div>;
    return (
      <button
        type="button"
        aria-pressed={day === chosen}
        onClick={() => onChoose(day)}
        className={`block w-full rounded-xl ${day === chosen ? "p-[3px] ring-2 ring-inset ring-ink-900" : ""}`}
      >
        <span className={look}>{inside}</span>
      </button>
    );
  };

  const arrow = `${SECOND_BUTTON} !px-3`;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading level={2} aria-live="polite">
          {title}
        </Heading>
        <div className="flex flex-wrap gap-2">
          {month === today.slice(0, 7) ? null : (
            <button
              type="button"
              onClick={() => onMonth(today.slice(0, 7))}
              className={SECOND_BUTTON}
            >
              {t("en", "cycle.month.today")}
            </button>
          )}
          <button
            type="button"
            aria-label={t("en", "cycle.month.before")}
            onClick={() => onMonth(shiftMonth(month, -1))}
            className={arrow}
          >
            <Icon lines="M15 6l-6 6 6 6" />
          </button>
          <button
            type="button"
            aria-label={t("en", "cycle.month.after")}
            onClick={() => onMonth(shiftMonth(month, 1))}
            className={arrow}
          >
            <Icon lines="M9 6l6 6-6 6" />
          </button>
        </div>
      </div>
      {/* To the edges of a phone, so that seven days are wide enough to tap. */}
      <div className="-mx-4 mt-3 sm:mx-0">
        <table aria-label={title} className="w-full table-fixed border-collapse">
          <thead>
            <tr>
              {weekdays.map((day) => (
                <th key={day} scope="col" className="p-0 py-1 text-sm font-medium text-ink-600">
                  <span aria-hidden="true">{short(day)}</span>
                  <span className="sr-only">{long(day)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, i) => (
              <tr key={week.find((day) => day !== null) ?? i}>
                {week.map((day, column) => (
                  <td key={day ?? column} className="p-0 text-center align-top">
                    {day ? cell(day) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Legend looks={estimate && !estimate.isOver ? (estimate.fertile ? 3 : 2) : 1} />
    </div>
  );
}

/** What the looks mean. Only those that the calendar can show now. */
function Legend({ looks }: { looks: number }) {
  const all = (["period", "estimatedPeriod", "fertile"] as const).slice(0, looks);
  const row = "flex items-center gap-2";
  const sign = "flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-md";
  return (
    <ul aria-label={t("en", "cycle.legend")} className="mt-3 flex flex-col gap-2 text-sm">
      {all.map((look) => (
        <li key={look} className={row}>
          <span aria-hidden="true" className={`${sign} ${classOf([look])}`} />
          {t("en", `cycle.legend.${look}`)}
        </li>
      ))}
      <li className={row}>
        <span aria-hidden="true" className={sign}>
          <Dot />
        </span>
        {t("en", "cycle.legend.entry")}
      </li>
    </ul>
  );
}
