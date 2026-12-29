// What a doctor sees of a visit share. The records and answers are described as in the PDF for
// a doctor (exports/packet-content.ts), with the same rules: what the person did not choose
// leaves no trace but "may not be complete", and what nobody has checked is not in it.
//
// It counts and quotes. It never says what a value or an answer means.

import { type CopyKey, t } from "@familia/copy";
import {
  daysBefore,
  DOCTOR_CHECK_IN_DAYS,
  dueDateFrom,
  isSensitive,
  isUncheckedSource,
  MOST_DOCTOR_MEASUREMENTS,
  MOST_PACKET_RECORDS,
  PacketSection,
  progressOn,
  summarizeCheckIns,
} from "@familia/domain";

import { sourceInWords } from "../exports/describe";
import { contentOf, idOf, sensitiveItems, type Stored } from "../exports/packet-content";
import { asWritten, type Printer } from "../exports/printable";

import type { Dates } from "../exports/packet-dates";
import type { Listed } from "../health-records/record-rows";
import type {
  DoctorShareItem,
  DoctorShareItemRef,
  DoctorShareSection,
  DoctorView,
  DoctorViewBlock,
  DoctorViewEntry,
  DoctorViewSection,
  LabResult,
  Measurement,
  PartialDate,
  PregnancyBasis,
} from "@familia/domain";

const words = (key: CopyKey, vars?: Record<string, string | number>) => t("en", key, vars);
const labelled = (label: string, value: string) => words("pdf.labelled", { label, value });
const maybe = (label: CopyKey, value: string | null) =>
  value?.trim() ? [labelled(words(label), value.trim())] : [];
const dayInWords = (dates: Dates, day: string) => dates.partial({ value: day, precision: "day" });

export type CheckInRow = {
  scoredAt: string;
  pain: number | null;
  mental: number | null;
  energy: number | null;
  physical: number | null;
  symptoms: string[];
  freeText: string | null;
};
export type PregnancyRow = {
  basis: PregnancyBasis;
  basisDate: string;
  /** Only the marked ones, the newest first. */
  marked: {
    day: string;
    feeling: string | null;
    pains: string[];
    pain: number | null;
    movement: string | null;
    note: string | null;
  }[];
};

/** All that the chosen parts are made of. A part that wasn't chosen is null. */
export type ShareData = {
  stored: Stored;
  dates: Dates;
  labResults: Listed<LabResult>[] | null;
  /** The newest first, and one more than is shown, to know that there are more. */
  measurements: Measurement[] | null;
  checkIns: CheckInRow[] | null;
  /** Undefined: none is followed now. */
  pregnancy: PregnancyRow | undefined | null;
};

const refKey = ({ kind, id }: DoctorShareItemRef) => `${kind} ${id}`;

// ─── What the person can choose one by one ────────────────────────────────

const canBeShown = ({ source, status }: Pick<LabResult, "source" | "status">) =>
  !isUncheckedSource(source) && status !== "entered_in_error";

/** With the ID of the record itself: a share shows what it says when it is opened. */
export const shareItems = (
  stored: Stored,
  labResults: Listed<LabResult>[],
  dates: Dates,
): DoctorShareItem[] => [
  ...sensitiveItems(stored, dates).map((item) => ({ ...item, id: idOf(item.id) })),
  ...labResults
    .filter((result) => isSensitive(result) && canBeShown(result))
    .map((result) => {
      const { name, details, marks, notes } = describeResult(result, dates, true);
      return {
        ...{ kind: "labResult" as const, id: result.id, section: "labResults" as const, name },
        ...{ details: [...details, ...marks], notes },
      };
    }),
];

// ─── Each part ────────────────────────────────────────────────────────────

const LAB_STATUSES: Partial<Record<LabResult["status"], CopyKey>> = {
  registered: "record.status.registered",
  preliminary: "record.status.preliminary",
  corrected: "record.status.corrected",
  amended: "record.status.amended",
  cancelled: "record.status.cancelled",
  unknown: "record.notKnown.results",
};

const takenOn = (date: PartialDate, dates: Dates) =>
  labelled(
    words("doctor.view.lab.takenOn"),
    date ? dates.partial(date) : words("pdf.value.notRecorded"),
  );

function describeResult(
  result: Listed<LabResult>,
  dates: Dates,
  withNotes: boolean,
): DoctorViewEntry {
  const value = [result.value, result.value && result.unit].filter(Boolean).join(" ");
  const status = LAB_STATUSES[result.status];
  return {
    name: result.name,
    details: [
      labelled(words("doctor.view.lab.result"), value || words("doctor.view.lab.noValue")),
      ...maybe("doctor.view.lab.range", result.referenceRange),
      ...maybe("doctor.view.lab.flag", result.flag),
      takenOn(result.takenOn, dates),
      ...maybe("doctor.view.lab.performedBy", result.performedBy),
      ...maybe("doctor.view.lab.panel", result.panel),
    ],
    marks: [
      sourceInWords(result.source),
      ...(result.changedByUser ? [words("pdf.changed")] : []),
      ...(status ? [words(status)] : []),
    ],
    notes: withNotes ? (result.notes ?? "") : "",
  };
}

const text = (line: string): DoctorViewBlock => ({ type: "text", text: line });
const list = (entries: DoctorViewEntry[]): DoctorViewBlock => ({ type: "list", entries });

function labSection(
  results: Listed<LabResult>[],
  dates: Dates,
  withNotes: boolean,
): DoctorViewSection {
  const newest = [...results].sort((a, b) => {
    const [first, second] = [a.takenOn?.value ?? "", b.takenOn?.value ?? ""];
    return first === second ? a.name.localeCompare(b.name) : first < second ? 1 : -1;
  });
  return {
    title: words("results.title"),
    blocks:
      newest.length === 0
        ? [text(words("doctor.view.noResults"))]
        : [list(newest.map((result) => describeResult(result, dates, withNotes)))],
  };
}

function readingInWords({ reading }: Measurement): string {
  if (reading.kind === "weight") {
    const { value, unit } = reading.typed;
    return words(`measurements.value.${unit}`, { value: String(Number(value.toFixed(2))) });
  }
  if (reading.kind === "heart_rate") {
    return words("measurements.value.heart_rate", { value: reading.perMinute });
  }
  const { systolic, diastolic } = reading;
  return words("measurements.value.blood_pressure", { systolic, diastolic });
}

function measurementSection(
  all: Measurement[],
  dates: Dates,
  withNotes: boolean,
): DoctorViewSection {
  const shown = all.slice(0, MOST_DOCTOR_MEASUREMENTS);
  const entries = shown.map((one) => ({
    name: labelled(words(`measurements.kind.${one.reading.kind}`), readingInWords(one)),
    details: [dayInWords(dates, one.measuredOn)],
    marks: [sourceInWords(one.source), ...(one.changedByUser ? [words("pdf.changed")] : [])],
    notes: withNotes ? (one.notes ?? "") : "",
  }));
  return {
    title: words("doctor.view.measurements"),
    blocks:
      entries.length === 0
        ? [text(words("doctor.view.measurements.none"))]
        : [
            ...(all.length > shown.length
              ? [text(words("doctor.view.measurements.newest", { count: shown.length }))]
              : []),
            list(entries),
          ],
  };
}

function checkInSection(
  checkIns: CheckInRow[],
  today: string,
  dayOf: (moment: string) => string,
): DoctorViewSection {
  const count = DOCTOR_CHECK_IN_DAYS;
  const first = daysBefore(today, count - 1);
  const summary = summarizeCheckIns(
    checkIns.filter(({ scoredAt }) => dayOf(scoredAt) >= first),
    dayOf,
  );
  const title = words("doctor.view.checkIns", { count });
  if (summary.checkInDays === 0) {
    return { title, blocks: [text(words("doctor.view.checkIns.none"))] };
  }
  return {
    title,
    blocks: [
      text(words("doctor.view.checkIns.days", { days: summary.checkInDays, count })),
      ...summary.questions.map(({ question, ...about }) =>
        text(
          words("doctor.view.checkIns.question", {
            question: words(`journal.${question}`),
            ...about,
          }),
        ),
      ),
      ...summary.symptoms.map(({ name, days }) =>
        text(words("doctor.view.checkIns.symptom", { symptom: name, days })),
      ),
      text(words("doctor.view.checkIns.about")),
    ],
  };
}

function weeksInWords(weeks: number, days: number): string {
  if (weeks === 0) return words("pregnancy.weeks.none");
  const whole =
    weeks === 1 ? words("pregnancy.weeks.one") : words("pregnancy.weeks.many", { count: weeks });
  if (days === 0) return whole;
  return days === 1
    ? words("pregnancy.weeks.andOneDay", { weeks: whole })
    : words("pregnancy.weeks.andDays", { weeks: whole, count: days });
}

const answers = (prefix: string, values: string[]) =>
  values.map((value) => words(`${prefix}.${value}` as CopyKey)).join(", ");

function pregnancySection(
  pregnancy: PregnancyRow | undefined,
  today: string,
  dates: Dates,
  withNotes: boolean,
): DoctorViewSection {
  const title = words("doctor.view.pregnancy");
  if (!pregnancy) return { title, blocks: [text(words("doctor.view.pregnancy.none"))] };
  const dueDate = dueDateFrom(pregnancy.basis, pregnancy.basisDate);
  const progress = progressOn(dueDate, today);
  const date = dayInWords(dates, dueDate);
  const entries = pregnancy.marked.map((one) => ({
    name: dayInWords(dates, one.day),
    details: [
      ...(one.feeling
        ? [
            words("pregnancy.checkIns.feeling", {
              answer: answers("pregnancy.feeling", [one.feeling]),
            }),
          ]
        : []),
      ...(one.pains.length > 0
        ? [words("pregnancy.checkIns.pains", { answer: answers("pregnancy.pains", one.pains) })]
        : []),
      ...(one.pain === null ? [] : [words("pregnancy.checkIns.pain", { answer: one.pain })]),
      ...(one.movement
        ? [
            words("pregnancy.checkIns.movement", {
              answer: answers("pregnancy.movement", [one.movement]),
            }),
          ]
        : []),
    ],
    marks: [],
    notes: withNotes ? (one.note ?? "") : "",
  }));
  return {
    title,
    blocks: [
      text(
        progress
          ? words("doctor.view.pregnancy.due", {
              date,
              weeks: weeksInWords(progress.weeks, progress.days),
            })
          : words("doctor.view.pregnancy.dueOnly", { date }),
      ),
      ...(entries.length === 0
        ? [text(words("doctor.view.pregnancy.noneMarked"))]
        : [text(words("doctor.view.pregnancy.marked")), list(entries)]),
    ],
  };
}

// ─── The page ─────────────────────────────────────────────────────────────

/** A web page can show every letter, so nothing is ever refused. */
const PRINTER = { places: [], at: () => asWritten } satisfies Pick<Printer, "places" | "at">;

const nameOf = ({ firstName, lastName }: Stored["person"]) =>
  [firstName, lastName].filter(Boolean).join(" ");

export function doctorView(
  { stored, dates, labResults, measurements, checkIns, pregnancy }: ShareData,
  share: { sections: DoctorShareSection[]; items: DoctorShareItemRef[]; expiresAt: Date },
  { now, today, dayOf }: { now: Date; today: string; dayOf: (moment: string) => string },
): DoctorView {
  const isWanted = new Set<DoctorShareSection>(share.sections);
  const isChosen = new Set(share.items.map(refKey));
  const withNotes = isWanted.has("notes");
  const chosen = sensitiveItems(stored, dates)
    .filter(({ kind, id }) => isChosen.has(refKey({ kind, id: idOf(id) })))
    .map(({ kind, id }) => ({ kind, id }));
  const packet = contentOf(stored, {
    reason: undefined,
    sections: PacketSection.options.filter((section) => isWanted.has(section)),
    ...{ chosen, dates, printer: PRINTER as unknown as Printer, now },
  });

  // One list of what is left out is easier to see than a heading for each.
  const isLeftOut = ({ blocks: [first] }: DoctorViewSection) =>
    first?.type === "text" && first.text === words("pdf.leftOut.about");
  const leftOut = packet.sections.filter(isLeftOut).map(({ title }) => title);
  const sections: DoctorViewSection[] = packet.sections.filter((one) => !isLeftOut(one));

  const possible = (labResults ?? []).filter(({ status }) => status !== "entered_in_error");
  const results = possible.filter(
    (one) => canBeShown(one) && (!isSensitive(one) || isChosen.has(refKey(labRef(one)))),
  );
  if (labResults) sections.push(labSection(results, dates, withNotes));
  else leftOut.push(words("pdf.leftOut", { what: words("results.title") }));
  if (measurements) sections.push(measurementSection(measurements, dates, withNotes));
  else leftOut.push(words("pdf.leftOut", { what: words("doctor.view.measurements") }));
  // Nothing says that these two exist and were not chosen: they would raise a question that the
  // person may not want to answer.
  if (checkIns) sections.push(checkInSection(checkIns, today, dayOf));
  if (pregnancy !== null) sections.push(pregnancySection(pregnancy, today, dates, withNotes));
  if (leftOut.length > 0) {
    sections.push({ title: words("doctor.view.leftOut"), blocks: leftOut.map(text) });
  }

  const isTooMuch = [...Object.values(stored.records), labResults ?? []].some(
    (records) => records.length > MOST_PACKET_RECORDS,
  );
  return {
    name: nameOf(stored.person),
    dateOfBirth: packet.dateOfBirth,
    madeOn: packet.madeOn,
    isIncomplete:
      packet.isIncomplete ||
      !labResults ||
      !measurements ||
      results.length < possible.length ||
      isTooMuch,
    openUntil: dates.madeOn(share.expiresAt),
    openForMs: Math.max(0, share.expiresAt.getTime() - now.getTime()),
    sections,
  };
}

const labRef = ({ id }: { id: string }) => ({ kind: "labResult" as const, id });
