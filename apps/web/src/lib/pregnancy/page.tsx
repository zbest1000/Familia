"use client";

import { t } from "@familia/copy";
import { calendarDay, type Pregnancy, PregnancyEndReason, progressOn } from "@familia/domain";
import { isConflict } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useId, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

import { CheckIns } from "./check-ins";
import { DateForm } from "./date-form";
import { useForgetUnsaved } from "./drafts";
import { CommonlyOffered, IfSomethingWorriesYou, WarningSigns } from "./information";
import { noonOf, progressInWords } from "./words";

/** What the parts of the page do once something has changed: the lists again, and a word. */
type Change = (said: string) => Promise<void>;

/**
 * The person follows a pregnancy here, and nobody else can see it. `testers`: medical lists that
 * no doctor has reviewed yet are only for the test version.
 */
export function PregnancyPage({ testers }: { testers: boolean }) {
  const [all, setAll] = useState<Pregnancy[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  useEffect(() => void load(), []);

  async function load() {
    setFailed(false);
    try {
      setAll(await api.listPregnancies());
    } catch {
      setFailed(true);
    }
  }
  const onChange: Change = async (text) => {
    await load();
    setSaid(text);
    refocus();
  };

  const current = all?.find(({ endedAt }) => !endedAt);
  const ended = all?.filter(({ endedAt }) => endedAt) ?? [];
  return (
    <main ref={area} className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "pregnancy.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "pregnancy.private")}
      </Text>
      <Said>{said}</Said>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "pregnancy.loadFailed")}
          onRetry={() => void load()}
        />
      ) : !all ? (
        <Text role="status" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      ) : (
        <div className="mt-6 space-y-6">
          {current ? (
            <Current key={current.id} pregnancy={current} testers={testers} onChange={onChange} />
          ) : null}
          {ended.map((one) => (
            <Ended key={one.id} pregnancy={one} canGoOn={!current} onChange={onChange} />
          ))}
          {testers && !current && ended[0] ? (
            <WarningSigns
              closed
              isOver={ended[0].endReason === "birth" || ended[0].endReason === "loss"}
            />
          ) : null}
          {current ? null : (
            <>
              <Card>
                <Heading level={2}>{t("en", "pregnancy.start.title")}</Heading>
                <Text className="mt-1">{t("en", "pregnancy.start.about")}</Text>
                <DateForm
                  submit={t("en", "pregnancy.start.button")}
                  onSave={async (dates) => {
                    try {
                      await api.startPregnancy(dates);
                      await onChange(t("en", "state.saved"));
                    } catch (err) {
                      if (!isConflict(err)) throw err;
                      await onChange(t("en", "pregnancy.start.taken"));
                    }
                  }}
                />
              </Card>
              <IfSomethingWorriesYou />
            </>
          )}
        </div>
      )}
    </main>
  );
}

function Current({
  pregnancy,
  testers,
  onChange,
}: {
  pregnancy: Pregnancy;
  testers: boolean;
  onChange: Change;
}) {
  const { day } = useDates();
  const [changing, setChanging] = useState(false);
  const { id, basis, basisDate, dueDate } = pregnancy;
  const progress = progressOn(dueDate, calendarDay(new Date()));
  const date = day(noonOf(dueDate));
  return (
    <>
      <Card>
        <Heading level={2}>{t("en", "pregnancy.now")}</Heading>
        {progress ? (
          <>
            <Text className="mt-2 text-3xl font-medium">{progressInWords(progress)}</Text>
            <Text className="text-lg">{t("en", `pregnancy.trimester.${progress.trimester}`)}</Text>
            <Text className="mt-3 font-semibold">{t("en", "pregnancy.due", { date })}</Text>
            <Text emphasis="secondary" className="text-sm">
              {t("en", "pregnancy.due.estimate")}
            </Text>
          </>
        ) : (
          <Text className="mt-2">{t("en", "pregnancy.due.passed", { date })}</Text>
        )}
        <Link href="/me/weeks/check-in" className={`mt-4 ${MAIN_LINK}`}>
          {t("en", "pregnancy.checkIn.open")}
        </Link>
      </Card>
      <IfSomethingWorriesYou />
      {testers ? (
        <>
          <WarningSigns />
          <CommonlyOffered progress={progress} />
        </>
      ) : null}
      <section aria-labelledby="check-ins">
        <Heading level={2} id="check-ins" className="mb-3">
          {t("en", "pregnancy.checkIns")}
        </Heading>
        <CheckIns pregnancyId={id} />
      </section>
      <section aria-labelledby="choices">
        <Heading level={2} id="choices" className="mb-3">
          {t("en", "pregnancy.settings")}
        </Heading>
        <Card className="flex flex-col items-start gap-4 [&>*]:max-w-full">
          <HomeSwitch pregnancy={pregnancy} />
          <button
            type="button"
            aria-expanded={changing}
            onClick={() => setChanging(!changing)}
            className={SECOND_BUTTON}
          >
            {t("en", "pregnancy.date.change")}
          </button>
          {changing ? (
            <DateForm
              before={{ basis, date: basisDate }}
              submit={t("en", "pregnancy.date.save")}
              onSave={async (dates) => {
                await api.updatePregnancy(id, { dates });
                setChanging(false);
                await onChange(t("en", "pregnancy.date.saved"));
              }}
            />
          ) : null}
          <End pregnancy={pregnancy} onChange={onChange} />
          <DeleteAll pregnancy={pregnancy} onChange={onChange} />
        </Card>
      </section>
    </>
  );
}

function HomeSwitch({ pregnancy }: { pregnancy: Pregnancy }) {
  const about = useId();
  const [on, setOn] = useState(pregnancy.showOnHome);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { refocus } = useRefocus<HTMLElement>();

  async function onSwitch() {
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    try {
      setOn((await api.updatePregnancy(pregnancy.id, { showOnHome: !on })).showOnHome);
    } catch (err) {
      setError(whyNotSaved(err, t("en", "pregnancy.home.failed")));
    }
    setBusy(false);
    refocus(opener);
  }

  return (
    <div className="w-full">
      <label className="flex min-h-11 items-center justify-between gap-3 font-medium">
        {t("en", "pregnancy.home.switch")}
        <span className="relative inline-flex shrink-0 items-center">
          <input
            type="checkbox"
            role="switch"
            aria-describedby={about}
            checked={on}
            disabled={busy}
            onChange={() => void onSwitch()}
            className="peer h-[28px] w-[48px] cursor-pointer appearance-none rounded-full border border-ink-500 bg-white checked:border-ink-900 checked:bg-ink-900"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[4px] h-[20px] w-[20px] rounded-full bg-ink-500 peer-checked:left-[24px] peer-checked:bg-white"
          />
        </span>
      </label>
      <Text id={about} emphasis="secondary" className="text-sm">
        {t("en", "pregnancy.home.about")}
      </Text>
      {error ? (
        <Text role="alert" emphasis="error" className="text-sm">
          {error}
        </Text>
      ) : null}
    </div>
  );
}

const REASONS = [...PregnancyEndReason.options, null];

function End({ pregnancy, onChange }: { pregnancy: Pregnancy; onChange: Change }) {
  const forgetUnsaved = useForgetUnsaved(pregnancy);
  const [reason, setReason] = useState<PregnancyEndReason | null>(null);
  return (
    <AskFirst
      open={t("en", "pregnancy.end.open")}
      title={t("en", "pregnancy.end.title")}
      yes={t("en", "pregnancy.end.yes")}
      no={t("en", "pregnancy.end.no")}
      failed={t("en", "pregnancy.end.failed")}
      onYes={async () => {
        await api.updatePregnancy(pregnancy.id, { end: { reason } });
        forgetUnsaved();
        await onChange(t("en", "pregnancy.end.done"));
      }}
    >
      <Text>{t("en", "pregnancy.end.about")}</Text>
      <fieldset className="min-w-0">
        <legend className="font-medium">{t("en", "pregnancy.end.why")}</legend>
        {REASONS.map((one) => (
          <label key={one ?? "none"} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name="reason"
              className="h-5 w-5 shrink-0"
              checked={reason === one}
              onChange={() => setReason(one)}
            />
            {t("en", `pregnancy.end.${one ?? "none"}`)}
          </label>
        ))}
      </fieldset>
    </AskFirst>
  );
}

function DeleteAll({ pregnancy, onChange }: { pregnancy: Pregnancy; onChange: Change }) {
  const forgetUnsaved = useForgetUnsaved(pregnancy);
  return (
    <AskFirst
      open={t("en", "pregnancy.delete.open")}
      title={t("en", "pregnancy.delete.title")}
      yes={t("en", "pregnancy.delete.yes")}
      no={t("en", "pregnancy.checkIns.keep")}
      failed={t("en", "pregnancy.deleteFailed")}
      onYes={async () => {
        await api.deletePregnancy(pregnancy.id);
        forgetUnsaved();
        await onChange(t("en", "pregnancy.delete.done"));
      }}
    >
      <Text>{t("en", "pregnancy.delete.about")}</Text>
    </AskFirst>
  );
}

/** Only the day it ended. The rest is there for whoever opens it. */
function Ended({
  pregnancy,
  canGoOn,
  onChange,
}: {
  pregnancy: Pregnancy;
  canGoOn: boolean;
  onChange: Change;
}) {
  const { id, endedAt, endReason } = pregnancy;
  const { day } = useDates();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function goOn() {
    setError(null);
    try {
      await api.updatePregnancy(id, { end: null });
      await onChange(t("en", "pregnancy.ended.goesOn"));
    } catch (err) {
      setError(whyNotSaved(err, t("en", "pregnancy.ended.goOnFailed")));
    }
  }

  return (
    <Card>
      <Heading level={2} className="!text-xl">
        {t("en", "pregnancy.ended", { date: day(endedAt ?? "") })}
      </Heading>
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="min-h-11 cursor-pointer py-3 underline">
          {t("en", "pregnancy.ended.open")}
        </summary>
        {open ? (
          <div className="flex flex-col items-start gap-4 [&>*]:max-w-full">
            {endReason ? (
              <Text>
                {t("en", "pregnancy.ended.reason", {
                  reason: t("en", `pregnancy.end.${endReason}`),
                })}
              </Text>
            ) : null}
            <CheckIns pregnancyId={id} />
            {canGoOn ? (
              <button type="button" onClick={() => void goOn()} className={SECOND_BUTTON}>
                {t("en", "pregnancy.ended.goOn")}
              </button>
            ) : null}
            {error ? (
              <Text role="alert" emphasis="error" className="text-sm">
                {error}
              </Text>
            ) : null}
            <DeleteAll pregnancy={pregnancy} onChange={onChange} />
          </div>
        ) : null}
      </details>
    </Card>
  );
}
