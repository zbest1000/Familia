"use client";

import { t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { isNotFound } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import Link from "next/link";
import { useRef } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { useSave } from "@/lib/doses/use-save";
import { clockInWords, shownIn, zoneHere } from "@/lib/doses/words";
import { recordPage } from "@/lib/records/kinds";
import { Said } from "@/lib/said";

import type { DayDose, DayMedication, DoseMedication, DoseState } from "@familia/domain";
import type { Route } from "next";

const STATES = {
  taken: "doses.taken",
  skipped: "doses.skipped",
  not_recorded: "doses.notRecorded",
} as const;

/** The second tap of a double tap would undo what the first one did. */
const DOUBLE_TAP_MS = 700;

/** The doses of one day. */
export function DoseList({
  doses,
  medications,
  page,
  reload,
}: {
  doses: DayDose[];
  medications: (DoseMedication & Partial<DayMedication>)[];
  page: Route;
  reload: () => Promise<void>;
}) {
  const byId = new Map(medications.map((one) => [one.id, one]));
  return (
    <ul className="divide-y divide-ink-200">
      {doses.map((dose) => {
        const medication = byId.get(dose.medicationId);
        // Several can be taken as needed in one minute.
        const key = `${dose.medicationId} ${dose.at} ${dose.asNeeded ? dose.markId : ""}`;
        return medication ? (
          <li key={key} className="px-4 py-3">
            <Dose {...{ dose, medication, page, reload }} name={`dose:${key}`} />
          </li>
        ) : null;
      })}
    </ul>
  );
}

/** One dose, with a tap to mark it, and one to undo that. */
function Dose({
  dose,
  medication,
  name,
  page,
  reload,
}: {
  dose: DayDose;
  medication: DoseMedication & Partial<DayMedication>;
  name: string;
  page: Route;
  reload: () => Promise<void>;
}) {
  const { locale, day } = useDates();
  const { busy, said, save, area } = useSave(name, page, reload);
  const { medicationId, at, asNeeded, state, markId } = dose;
  const shown = shownIn(medication, day);
  const time = clockInWords(locale, at);
  const label = { name: shown.label, time };

  const changedAt = useRef(-DOUBLE_TAP_MS);
  async function change(send: () => Promise<unknown>) {
    if (performance.now() - changedAt.current < DOUBLE_TAP_MS) return;
    const isDone = await save(send, null);
    changedAt.current = performance.now();
    // One that was taken as needed is not on the list any more, and its button had the focus.
    if (isDone && asNeeded) document.querySelector("h1")?.focus();
  }
  const mark = (to: DoseState) =>
    change(() => api.markDose({ medicationId, dueAt: at, state: to, timeZone: zoneHere() }));
  const undo = (id: string) =>
    change(async () => {
      try {
        await api.undoDoseMark(id);
      } catch (err) {
        // Undone already is what they asked for.
        if (!isNotFound(err)) throw err;
      }
    });

  return (
    <div ref={area} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <p className="text-lg font-medium">{time}</p>
        <p className="[overflow-wrap:anywhere]">
          {isSensitive(medication) ? (
            <Link
              href={recordPage("medications", medicationId)}
              className="inline-flex min-h-11 items-center underline"
            >
              {shown.name}
            </Link>
          ) : (
            shown.name
          )}
          {shown.about ? <span className="block text-sm text-ink-600">{shown.about}</span> : null}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {state === "open" ? null : (
          <Text className={markId ? "font-semibold" : "w-full text-ink-600"}>
            {t("en", asNeeded ? "doses.takenAsNeeded" : STATES[state])}
          </Text>
        )}
        {markId ? (
          <button
            type="button"
            data-focus
            disabled={busy}
            onClick={() => void undo(markId)}
            aria-label={t("en", "doses.undo.label", label)}
            className={SECOND_BUTTON}
          >
            {t("en", "action.undo")}
          </button>
        ) : (
          <>
            <button
              type="button"
              data-focus
              disabled={busy}
              onClick={() => void mark("taken")}
              aria-label={t("en", "doses.taken.label", label)}
              className={MAIN_BUTTON.replace("mt-2 ", "")}
            >
              {t("en", "doses.taken")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void mark("skipped")}
              aria-label={t("en", "doses.skipped.label", label)}
              className={SECOND_BUTTON}
            >
              {t("en", "doses.skipped")}
            </button>
          </>
        )}
      </div>
      {said ? (
        <div className="w-full">
          <Said failed={said.failed} className="">
            {said.text}
          </Said>
        </div>
      ) : null}
    </div>
  );
}
