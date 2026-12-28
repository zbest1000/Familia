"use client";

import { type CopyKey, t } from "@familia/copy";
import { summarizeCycles } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";
import { Day, unsavedDays } from "@/lib/cycle/day";
import { Estimates, useDayInWords } from "@/lib/cycle/estimates";
import { Month } from "@/lib/cycle/month";
import { Settings, TurnOn } from "@/lib/cycle/settings";
import { useCycle } from "@/lib/cycle/use-cycle";
import { useAllDrafts } from "@/lib/drafts";
import { LinkList } from "@/lib/link-list";
import { LoadFailed } from "@/lib/load-failed";
import { todayHere } from "@/lib/records/dates";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useOnlyTesters } from "@/lib/testers";

import type { CycleCalendar, CycleDay } from "@familia/domain";

export default function CyclePage() {
  const { calendar, failed, load, putDay } = useCycle();
  const { typed, drop } = useAllDrafts();
  const [said, setSaid] = useState<{ text: CopyKey; failed: boolean } | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  async function reload() {
    setSaid(null);
    const wasOn = calendar?.on;
    const now = await load();
    // The whole page is another one then, and the button that was pressed is gone.
    if (now && now.on !== wasOn) refocus();
  }

  async function onTurnedOff() {
    await reload();
    setSaid({ text: "cycle.day.turnedOff", failed: true });
  }

  async function onDeleteAll() {
    // Also what was not saved: they asked for all of it to be gone.
    for (const date of unsavedDays(typed.keys())) drop(`cycle-day:${date}`);
    await load();
    setSaid({ text: "cycle.deleteAll.done", failed: false });
    refocus();
  }

  const props = calendar && { calendar, reload, onDeleteAll };
  return (
    <main ref={area} className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1} data-focus tabIndex={-1} className="outline-none">
        {t("en", "cycle.title")}
      </Heading>
      <Said failed={said?.failed ?? false}>{said ? t("en", said.text) : null}</Said>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "cycle.loadFailed")}
          onRetry={() => void load()}
        />
      ) : !props ? (
        <Text className="mt-6">{t("en", "state.loading")}</Text>
      ) : props.calendar.on ? (
        <>
          <Text emphasis="secondary" className="mt-1">
            {t("en", "cycle.private")}
          </Text>
          <Calendar
            calendar={props.calendar}
            putDay={(date, day) => {
              setSaid(null);
              putDay(date, day);
            }}
            onTurnedOff={onTurnedOff}
          />
          <div className="mt-6">
            <Settings {...props} />
          </div>
        </>
      ) : (
        <TurnOn {...props} />
      )}
    </main>
  );
}

/** The month and the day are only here, and never in the address, which is kept in histories. */
function Calendar({
  calendar,
  putDay,
  onTurnedOff,
}: {
  calendar: CycleCalendar;
  putDay: (date: string, day: CycleDay | null) => void;
  onTurnedOff: () => Promise<void>;
}) {
  const inWords = useDayInWords();
  const today = todayHere();
  const [chosen, setChosen] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const isTest = useOnlyTesters();
  const unsaved = unsavedDays(useAllDrafts().typed.keys());
  const { estimate } = summarizeCycles(calendar.days, today);
  const others = unsaved.filter((date) => date !== chosen);

  function goTo(date: string) {
    setChosen(date);
    setMonth(date.slice(0, 7));
  }

  return (
    <div className="mt-6 space-y-6">
      <Month
        month={month}
        onMonth={setMonth}
        today={today}
        days={calendar.days}
        // The rule for the fertile days is a medical one that no doctor has reviewed.
        estimate={estimate && { ...estimate, fertile: isTest ? estimate.fertile : null }}
        unsaved={unsaved}
        chosen={chosen}
        onChoose={setChosen}
      />
      {others.length > 0 ? (
        <Card>
          <Text className="font-medium">{t("en", "cycle.day.unsaved")}</Text>
          <div className="mt-2 flex flex-wrap gap-2">
            {others.map((date) => (
              <button key={date} type="button" onClick={() => goTo(date)} className={SECOND_BUTTON}>
                {inWords(date)}
              </button>
            ))}
          </div>
        </Card>
      ) : null}
      <Day
        key={chosen}
        date={chosen}
        saved={calendar.days.find(({ date }) => date === chosen)}
        onChange={putDay}
        onTurnedOff={onTurnedOff}
      />
      <Card>
        <Heading level={2} className="mb-2 !text-xl">
          {t("en", "cycle.estimates")}
        </Heading>
        <Estimates estimate={estimate} />
      </Card>
      <LinkList
        items={[{ href: "/cycle/past", name: "cycle.past.title", about: "cycle.past.about" }]}
      />
    </div>
  );
}
