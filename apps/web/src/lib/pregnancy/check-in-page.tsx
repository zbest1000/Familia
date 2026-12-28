"use client";

import { type CopyKey, t } from "@familia/copy";
import {
  asksAboutMovement,
  calendarDay,
  type Pregnancy,
  type PregnancyCheckIn,
  PregnancyFeeling,
  PregnancyMovement,
  PregnancyPain,
  TEXT_LIMITS,
} from "@familia/domain";
import { changedSince, isConflict, isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { type FormEvent, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON, MAIN_LINK } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import { Chips } from "./chips";
import { CHECK_IN_DRAFT } from "./drafts";
import { AboutMovement, IfSomethingWorriesYou } from "./information";
import { noonOf } from "./words";

type Answers = {
  feeling: PregnancyFeeling | null;
  pains: PregnancyPain[];
  pain: number | null;
  movement: PregnancyMovement | null;
  note: string;
  tellDoctor: boolean;
};
/** With the day it is for: a form that is open at midnight stays about the day it began. */
type Draft = Answers & { pregnancyId: string; day: string; ifUpdatedAt: string | null };

const NOTHING: Answers = {
  ...{ feeling: null, pains: [], pain: null, movement: null, note: "", tellDoctor: false },
};

const isNothing = ({ feeling, pains, pain, movement, note }: Answers) =>
  [feeling, pain, movement].every((answer) => answer === null) &&
  pains.length === 0 &&
  !note.trim();

function draftOf(pregnancyId: string, day: string, saved?: PregnancyCheckIn): Draft {
  if (!saved) return { pregnancyId, day, ifUpdatedAt: null, ...NOTHING };
  const { feeling, pains, pain, movement, note, tellDoctor, updatedAt } = saved;
  return {
    ...{ pregnancyId, day, ifUpdatedAt: updatedAt },
    ...{ feeling, pains, pain, movement, note: note ?? "", tellDoctor },
  };
}

const PAIN_SCORES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: n, name: String(n) }));

type Loaded = { pregnancy: Pregnancy; today: Draft } | "none";

export function PregnancyCheckInPage({ testers }: { testers: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const { area, refocus } = useRefocus<HTMLElement>();

  useEffect(() => void load(), []);

  async function load() {
    setFailed(false);
    try {
      const pregnancy = (await api.listPregnancies()).find(({ endedAt }) => !endedAt);
      if (!pregnancy) return setLoaded("none");
      const today = calendarDay(new Date());
      const saved = (await api.listPregnancyCheckIns(pregnancy.id)).find(
        ({ day }) => day === today,
      );
      setLoaded({ pregnancy, today: draftOf(pregnancy.id, today, saved) });
    } catch {
      setFailed(true);
    }
  }

  const back = (
    <Link href="/me/weeks" className={`mt-4 ${MAIN_LINK}`}>
      {t("en", "pregnancy.checkIn.back")}
    </Link>
  );
  if (done) {
    return (
      <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
        <Heading level={1} data-focus tabIndex={-1} className="outline-none">
          {t("en", "checkin.savedTitle")}
        </Heading>
        <Card className="mt-6">
          <Text emphasis="secondary">{t("en", "checkin.saved")}</Text>
          {back}
        </Card>
        <div className="mt-6">
          <IfSomethingWorriesYou />
        </div>
      </main>
    );
  }
  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "pregnancy.checkIn.title")}</Heading>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "pregnancy.loadFailed")}
          onRetry={() => void load()}
        />
      ) : !loaded ? (
        <Text role="status" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      ) : loaded === "none" ? (
        <Card className="mt-6">
          <Text>{t("en", "pregnancy.checkIn.nobody")}</Text>
          {back}
        </Card>
      ) : (
        <CheckInForm
          {...loaded}
          testers={testers}
          onSaved={() => {
            setDone(true);
            refocus();
          }}
        />
      )}
    </main>
  );
}

function CheckInForm({
  pregnancy,
  today,
  testers,
  onSaved,
}: Exclude<Loaded, "none"> & { testers: boolean; onSaved: () => void }) {
  const { day: inWords } = useDates();
  const [kept, keep, forget] = useDraft<Draft | null>(CHECK_IN_DRAFT, null);
  // One of another pregnancy is of no use: that one was ended or deleted.
  const draft = kept?.pregnancyId === pregnancy.id ? kept : today;
  const { busy, begin, end, isHere, tell } = useSaving(CHECK_IN_DRAFT);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { refocus } = useRefocus<HTMLElement>();

  function set(some: Partial<Answers>) {
    const next = { ...draft, ...some };
    // As it was: nothing to lose, so the browser doesn't ask when the page is closed.
    keep(JSON.stringify(next) === JSON.stringify(today) ? null : next);
  }
  /** The answer, or none if it was this one already. */
  const answer = <T,>(before: T | null, tapped: T) => (before === tapped ? null : tapped);

  async function whyNot(err: unknown, wasOnline: boolean): Promise<string> {
    const now = (await changedSince(err)) as PregnancyCheckIn | null;
    if (now) {
      keep({ ...draft, ifUpdatedAt: now.updatedAt });
      return t("en", "pregnancy.checkIn.changedSince");
    }
    if (isConflict(err) || isNotFound(err)) return t("en", "pregnancy.checkIn.ended");
    const [failed, unsure]: CopyKey[] = isHere()
      ? ["checkin.failed", "checkin.unsure"]
      : ["left.checkIn.failed", "left.checkIn.unsure"];
    return whyNotSurelySaved(err, {
      wasOnline,
      failed: t("en", failed ?? "checkin.failed"),
      unsure: t("en", unsure ?? "checkin.unsure"),
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(isNothing(draft) ? t("en", "checkin.nothing") : null);
    const found = findProblem([
      {
        id: "note",
        label: t("en", "pregnancy.checkIn.note"),
        value: draft.note,
        limit: TEXT_LIMITS.checkInNote,
      },
    ]);
    setProblem(found);
    if (found) goToProblem(found);
    if (isNothing(draft) || found || !begin()) return;
    const opener = document.activeElement;
    const wasOnline = navigator.onLine;
    let saved = false;
    try {
      const { pregnancyId, note, ...rest } = draft;
      await api.savePregnancyCheckIn(pregnancyId, { ...rest, note: note.trim() || null });
      saved = true;
      forget();
      if (isHere()) onSaved();
      else tell({ text: t("en", "checkin.saved") });
    } catch (err) {
      const text = await whyNot(err, wasOnline);
      if (isHere()) setError(text);
      else {
        const page = { href: "/me/weeks/check-in", name: t("en", "left.checkIn.page") } as const;
        tell({ failed: true, text, page });
      }
    } finally {
      end(saved);
      if (!saved) refocus(opener);
    }
  }

  const asksMovement = draft.movement !== null || asksAboutMovement(pregnancy.dueDate, draft.day);
  return (
    <>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "pregnancy.checkIn.day", { date: inWords(noonOf(draft.day)) })}
      </Text>
      <Card className="mt-6">
        <form noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
          {/* Not while it saves: what is saved is always what is on the page. */}
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-6">
            <Chips
              label={t("en", "pregnancy.checkIn.feeling")}
              options={PregnancyFeeling.options.map((value) => ({
                value,
                name: t("en", `pregnancy.feeling.${value}`),
              }))}
              isOn={(value) => draft.feeling === value}
              onTap={(value) => set({ feeling: answer(draft.feeling, value) })}
            />
            <Chips
              label={t("en", "pregnancy.checkIn.pains")}
              options={PregnancyPain.options.map((value) => ({
                value,
                name: t("en", `pregnancy.pains.${value}`),
              }))}
              isOn={(value) => draft.pains.includes(value)}
              onTap={(value) =>
                set({
                  // In one order, as they are saved.
                  pains: PregnancyPain.options.filter(
                    (one) => draft.pains.includes(one) !== (one === value),
                  ),
                })
              }
            />
            <Chips
              label={t("en", "pregnancy.checkIn.pain")}
              hint={t("en", "pregnancy.checkIn.painHint")}
              options={PAIN_SCORES}
              isOn={(value) => draft.pain === value}
              onTap={(value) => set({ pain: answer(draft.pain, value) })}
            />
            {asksMovement ? (
              <div>
                <Chips
                  label={t("en", "pregnancy.checkIn.movement")}
                  options={PregnancyMovement.options.map((value) => ({
                    value,
                    name: t("en", `pregnancy.movement.${value}`),
                  }))}
                  isOn={(value) => draft.movement === value}
                  onTap={(value) => set({ movement: answer(draft.movement, value) })}
                />
                {testers ? <AboutMovement /> : null}
              </div>
            ) : null}
            <Field
              id="note"
              label={t("en", "pregnancy.checkIn.note")}
              rows={3}
              value={draft.note}
              onChange={(note) => set({ note })}
              problem={problem}
            />
            <div>
              <label className="flex min-h-11 items-center gap-3 font-medium">
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0"
                  aria-describedby="tell-about"
                  checked={draft.tellDoctor}
                  onChange={(e) => set({ tellDoctor: e.target.checked })}
                />
                {t("en", "pregnancy.checkIn.tellDoctor")}
              </label>
              <Text id="tell-about" emphasis="secondary" className="text-sm">
                {t("en", "pregnancy.checkIn.tellDoctorAbout")}
              </Text>
            </div>
          </fieldset>
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}
          <div>
            <button type="submit" disabled={busy} className={MAIN_BUTTON}>
              {t("en", "pregnancy.checkIn.save")}
            </button>
          </div>
        </form>
      </Card>
      <div className="mt-6">
        <IfSomethingWorriesYou />
      </div>
    </>
  );
}
