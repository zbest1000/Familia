"use client";

import { t } from "@familia/copy";
import { isCycleOff } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useId, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyFailed } from "@/lib/why-failed";

import type { CycleCalendar, CycleSettings } from "@familia/domain";

/** Changes the settings, one at a time, and says why if it can't. */
function useChange(onChange: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  async function change(what: Partial<CycleSettings>) {
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    try {
      await api.changeCycleSettings(what);
      await onChange();
    } catch (err) {
      // Turned off somewhere else: trying again would fail each time.
      if (await isCycleOff(err)) await onChange();
      else setError(whyFailed(err, t("en", "cycle.settings.failed")));
    }
    setBusy(false);
    refocus(opener);
  }
  return { busy, error, change, area };
}

function DeleteAll({ onDeleted }: { onDeleted: () => Promise<void> }) {
  return (
    <AskFirst
      open={t("en", "cycle.deleteAll")}
      title={t("en", "cycle.deleteAll.title")}
      yes={t("en", "cycle.deleteAll")}
      no={t("en", "cycle.delete.no")}
      failed={t("en", "cycle.delete.failed")}
      onYes={async () => {
        await api.deleteAllCycleDays();
        await onDeleted();
      }}
    >
      <Text>{t("en", "cycle.deleteAll.about")}</Text>
    </AskFirst>
  );
}

type Props = {
  calendar: CycleCalendar;
  /** Gets the calendar again, after a change that the API has saved. */
  reload: () => Promise<void>;
  onDeleteAll: () => Promise<void>;
};

/** For someone who has not turned it on, or turned it off again. */
export function TurnOn({ calendar, reload, onDeleteAll }: Props) {
  const { busy, error, change, area } = useChange(reload);
  return (
    <Card className="mt-6">
      <div ref={area} className="space-y-3">
        <Heading level={2}>{t("en", "cycle.off.title")}</Heading>
        <Text>{t("en", "cycle.off.about")}</Text>
        <Text>{t("en", "cycle.private")}</Text>
        <Text>{t("en", "cycle.off.choice")}</Text>
        {calendar.hasDays ? <Text>{t("en", "cycle.off.kept")}</Text> : null}
        <button
          type="button"
          disabled={busy}
          onClick={() => void change({ on: true })}
          className={MAIN_BUTTON}
        >
          {t("en", "cycle.turnOn")}
        </button>
        <Said failed>{error}</Said>
        {calendar.hasDays ? <DeleteAll onDeleted={onDeleteAll} /> : null}
      </div>
    </Card>
  );
}

export function Settings({ calendar, reload, onDeleteAll }: Props) {
  const { busy, error, change, area } = useChange(reload);
  const about = useId();
  return (
    <Card>
      <div ref={area} className="space-y-4">
        <Heading level={2} className="!text-xl">
          {t("en", "cycle.settings")}
        </Heading>
        <div>
          <label className="flex min-h-11 items-center justify-between gap-3 font-medium">
            {t("en", "cycle.home")}
            <span className="relative inline-flex shrink-0 items-center">
              <input
                type="checkbox"
                role="switch"
                aria-describedby={about}
                checked={calendar.showOnHome}
                disabled={busy}
                onChange={(e) => void change({ showOnHome: e.target.checked })}
                className="peer h-[28px] w-[48px] cursor-pointer appearance-none rounded-full border border-ink-500 bg-white checked:border-ink-900 checked:bg-ink-900"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-[4px] h-[20px] w-[20px] rounded-full bg-ink-500 peer-checked:left-[24px] peer-checked:bg-white"
              />
            </span>
          </label>
          <Text id={about} emphasis="secondary" className="text-sm">
            {t("en", "cycle.home.about")}
          </Text>
        </div>
        <Said failed>{error}</Said>
        <div>
          <Text emphasis="secondary" className="mb-2 text-sm">
            {t("en", "cycle.turnOff.about")}
          </Text>
          <button
            type="button"
            disabled={busy}
            onClick={() => void change({ on: false })}
            className={SECOND_BUTTON}
          >
            {t("en", "cycle.turnOff")}
          </button>
        </div>
        {calendar.hasDays ? <DeleteAll onDeleted={onDeleteAll} /> : null}
      </div>
    </Card>
  );
}
