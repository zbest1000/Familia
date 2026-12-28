// What someone answered, in words, for the page in Me.

import { type CopyKey, t } from "@familia/copy";
import {
  type AnswerKey,
  bmiOf,
  isPartialDateValue,
  type HealthAnswers,
  type NoneStatement,
} from "@familia/domain";

import { measureInWords } from "@/lib/health/form";
import { STATEMENT_TEXTS } from "@/lib/health-screens";
import { dateInWords } from "@/lib/records/dates";

import type { useDates } from "@/lib/dates";

type Dates = ReturnType<typeof useDates>;
/** `value` null: not answered. */
export type Row = { label: CopyKey; value: string | null; about?: string };

const said = (state: "unknown" | "declined") =>
  t("en", state === "unknown" ? "health.dontKnow" : "health.ratherNot");

/** The day of an answer. One from elsewhere can have only a day, which is the same everywhere. */
function answeredOn(at: string, { locale, day }: Dates): string {
  const date = isPartialDateValue(at, "day")
    ? dateInWords(locale, { value: at, precision: "day" })
    : day(at);
  return t("en", "health.answeredOn", { date });
}

function row<T extends { state: string; at?: string }>(
  label: CopyKey,
  answer: T | undefined,
  words: (answered: Extract<T, { state: "answered" }>) => string,
  dates: Dates,
  unknown: CopyKey = "health.dontKnow",
): Row {
  if (!answer) return { label, value: null };
  const { state, at } = answer;
  const value =
    state === "unknown"
      ? t("en", unknown)
      : state === "declined"
        ? said(state)
        : words(answer as Extract<T, { state: "answered" }>);
  return { label, value, ...(at && { about: answeredOn(at, dates) }) };
}

export function basicsRows(answers: HealthAnswers, dates: Dates): Row[] {
  const { sexAtBirth, organs, heightCm, weightKg } = answers;
  return [
    row(
      "profile.sexAtBirth",
      sexAtBirth,
      ({ value }) => t("en", `profile.sexAtBirth.${value}`),
      dates,
    ),
    row(
      "health.organs",
      organs,
      ({ value }) =>
        value.length === 0
          ? t("en", "health.organs.none")
          : value.map((organ) => t("en", `health.organ.${organ}`)).join(", "),
      dates,
    ),
    row("health.height", heightCm, ({ typed }) => measureInWords(typed), dates),
    row("health.weight", weightKg, ({ typed }) => measureInWords(typed), dates),
    ...(heightCm?.state === "answered" && weightKg?.state === "answered"
      ? [
          {
            label: "health.bmi" as const,
            value: bmiOf(heightCm.typed, weightKg.typed).toLocaleString(dates.locale),
            about: t("en", "health.bmi.about"),
          },
        ]
      : []),
  ];
}

export function statementRow(
  key: NoneStatement,
  label: CopyKey,
  answers: HealthAnswers,
  dates: Dates,
): Row {
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  return row(label, answers[key], () => t("en", STATEMENT_TEXTS[key]), dates);
}

export function smokingRows({ smoking }: HealthAnswers, dates: Dates): Row[] {
  const first = row(
    "health.smoking.question",
    smoking,
    ({ value }) => t("en", `health.smoking.${value.status}`),
    dates,
  );
  if (smoking?.state !== "answered" || smoking.value.status === "never") return [first];
  const { status, perDay, years, stopped } = smoking.value;
  const detail = <T>(
    label: CopyKey,
    value: T | "unknown" | "declined" | undefined,
    words: (value: T) => string,
  ): Row => ({
    label,
    value:
      value === undefined
        ? null
        : value === "unknown" || value === "declined"
          ? said(value as "unknown" | "declined")
          : words(value as T),
  });
  return [
    first,
    detail("health.smoking.perDay", perDay, (count) =>
      t("en", "health.smoking.perDayValue", { count }),
    ),
    detail("health.smoking.years", years, (count) =>
      t("en", "health.smoking.yearsValue", { count }),
    ),
    ...(status === "former"
      ? [detail("health.smoking.stopped", stopped, (date) => dateInWords(dates.locale, date))]
      : []),
  ];
}

export function cancerRows({ hadCancer, riskGene }: HealthAnswers, dates: Dates): Row[] {
  const withWhich = (yes: CopyKey, which: string | undefined) =>
    [t("en", yes), which].filter(Boolean).join(": ");
  return [
    row(
      "health.cancer.question",
      hadCancer,
      ({ value: { had, which } }) => {
        if (!had) return t("en", "health.cancer.no");
        return withWhich(
          "health.cancer.yes",
          typeof which === "string" ? said(which) : which?.join(", "),
        );
      },
      dates,
    ),
    row(
      "health.gene.question",
      // Its own words: they chose "I don't know, or I had no test".
      riskGene,
      ({ value: { has, which } }) => {
        if (!has) return t("en", "health.gene.no");
        return withWhich("health.gene.yes", typeof which === "string" ? said(which) : which?.name);
      },
      dates,
      "health.gene.unknown",
    ),
  ];
}

/** One answer in words. Only smoking can have several rows. */
export function rowsOfAnswer(key: AnswerKey, answers: HealthAnswers, dates: Dates): Row[] {
  const basics = ["sexAtBirth", "organs", "heightCm", "weightKg"].indexOf(key);
  if (basics >= 0) return basicsRows(answers, dates).slice(basics, basics + 1);
  if (key === "smoking") return smokingRows(answers, dates);
  if (key === "hadCancer") return cancerRows(answers, dates).slice(0, 1);
  if (key === "riskGene") return cancerRows(answers, dates).slice(1);
  // No row shows the question of a statement here: it stands beside it.
  return [statementRow(key as NoneStatement, "health.relatives.question", answers, dates)];
}
