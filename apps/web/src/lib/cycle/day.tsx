"use client";

import { type CopyKey, t } from "@familia/copy";
import {
  type CycleAnswers,
  CycleBleeding,
  CycleBody,
  type CycleDay,
  CycleMood,
  inCycleOrder,
  isEmptyCycleDay,
} from "@familia/domain";
import { changedSince, isCycleOff, isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type ReactNode, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDayInWords } from "@/lib/cycle/estimates";
import { useDraft } from "@/lib/drafts";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

/** With the version that the person saw, so that they never replace one that they didn't. */
type Draft = CycleAnswers & { seen: string | null };

const KEY = "cycle-day:";
/** The dates of the days that are not saved, from the keys of all drafts. */
export const unsavedDays = (keys: Iterable<string>): string[] =>
  [...keys].flatMap((key) => (key.startsWith(KEY) ? key.slice(KEY.length) : [])).sort();

function draftOf(day: CycleDay | undefined): Draft {
  const { bleeding = null, body = [], mood = [], pain = null, updatedAt = null } = day ?? {};
  return { ...inCycleOrder({ bleeding, body, mood, pain }), seen: updatedAt };
}

/** "Medium, Cramps, Pain 4" */
const inShort = ({ bleeding, body, mood, pain }: CycleAnswers): string =>
  [
    ...(bleeding ? [t("en", `cycle.bleeding.${bleeding}`)] : []),
    ...body.map((sign) => t("en", `cycle.body.${sign}`)),
    ...mood.map((one) => t("en", `cycle.mood.${one}`)),
    ...(pain === null ? [] : [t("en", "cycle.day.pain.said", { pain })]),
  ].join(", ");

function Chip({
  isOn,
  onClick,
  className = "px-4",
  children,
}: {
  isOn: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onClick}
      className={`min-h-11 min-w-11 rounded-full py-1 ${className} ${
        isOn ? "bg-ink-900 text-white" : "border border-ink-400 bg-white hover:bg-ink-50"
      }`}
    >
      {children}
    </button>
  );
}

const Group = ({ title, children }: { title: CopyKey; children: ReactNode }) => (
  <fieldset className="min-w-0">
    <legend className="mb-2 text-lg font-medium">{t("en", title)}</legend>
    <div className="flex flex-wrap gap-2">{children}</div>
  </fieldset>
);

const PAIN = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

type Outcome = { text: CopyKey | null; words?: string; failed: boolean; theirs?: CycleDay };

/**
 * All that is said about one day. Every answer can be left out. It is saved with a button and
 * not with each tap, so that a tap by mistake is never kept.
 */
export function Day({
  date,
  saved,
  onChange,
  onTurnedOff,
}: {
  date: string;
  saved: CycleDay | undefined;
  /** What the API has for this date now, or nothing. */
  onChange: (date: string, day: CycleDay | null) => void;
  /** The calendar was turned off elsewhere. The page says so, because this goes away then. */
  onTurnedOff: () => Promise<void>;
}) {
  const inWords = useDayInWords();
  const key = `${KEY}${date}`;
  const [draft, setDraft, forget] = useDraft<Draft>(key, draftOf(saved));
  const { busy, begin, end, isHere, tell } = useSaving(key);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const { seen, ...answers } = draft;

  function set(some: Partial<CycleAnswers>) {
    setOutcome(null);
    setDraft({ ...inCycleOrder({ ...answers, ...some }), seen });
  }
  const toggle = <T,>(all: T[], one: T): T[] =>
    all.includes(one) ? all.filter((other) => other !== one) : [...all, one];

  /** What to say about a save that failed, after taking over what the API has now. */
  async function outcomeOf(err: unknown, wasOnline: boolean): Promise<Outcome | null> {
    const theirs = (await changedSince(err)) as CycleDay | null;
    if (theirs) {
      onChange(date, theirs);
      setDraft({ ...answers, seen: theirs.updatedAt });
      return { text: "cycle.day.changed", failed: true, theirs };
    }
    if (await isCycleOff(err)) {
      await onTurnedOff();
      return null;
    }
    if (isNotFound(err)) {
      onChange(date, null);
      setDraft({ ...answers, seen: null });
      return { text: "cycle.day.gone", failed: true };
    }
    const words = whyNotSurelySaved(err, {
      wasOnline,
      failed: t("en", "cycle.day.failed"),
      unsure: t("en", "cycle.day.unsure"),
    });
    return { text: null, words, failed: true };
  }

  async function save() {
    if (isEmptyCycleDay(answers)) {
      setOutcome({ text: saved ? "cycle.day.cleared" : "cycle.day.nothing", failed: true });
      return;
    }
    const opener = document.activeElement;
    if (!begin()) return;
    setOutcome(null);
    let isSaved = false;
    const wasOnline = navigator.onLine;
    try {
      const day = await api.saveCycleDay({ ...answers, date, ifUpdatedAt: seen });
      isSaved = true;
      forget();
      onChange(date, day);
      if (isHere()) setOutcome({ text: "cycle.day.saved", failed: false });
      // Read by whoever looks at the screen then, so it does not say what was saved.
      else tell({ text: t("en", "left.health.saved") });
    } catch (err) {
      if (isHere()) setOutcome(await outcomeOf(err, wasOnline));
      else {
        const why = whyNotSurelySaved(err, {
          wasOnline,
          failed: t("en", "left.health.failed"),
          unsure: t("en", "left.health.unsure"),
        });
        const page = { href: "/cycle", name: t("en", "left.health.page") } as const;
        tell({ failed: true, text: why, page });
      }
    } finally {
      end(isSaved);
      refocus(opener);
    }
  }

  async function remove(id: string) {
    try {
      await api.deleteCycleDay(id);
    } catch (err) {
      // Gone already is what they asked for.
      if (!isNotFound(err)) throw err;
    }
    forget();
    onChange(date, null);
    setOutcome({ text: "cycle.day.deleted", failed: false });
    refocus();
  }

  const pain = (score: number) =>
    score === 0 ? "cycle.pain.none" : score === 10 ? "cycle.pain.worst" : null;

  return (
    <Card>
      <div ref={area}>
        <Heading level={2} className="!text-xl">
          {inWords(date)}
        </Heading>
        <Text emphasis="secondary" className="mt-1 text-sm">
          {t("en", "cycle.day.how")}
        </Text>
        {/* Not while it saves: what is saved is always what is on the page. */}
        <fieldset disabled={busy} className="mt-4 flex min-w-0 flex-col gap-5">
          <Group title="cycle.day.bleeding">
            {CycleBleeding.options.map((one) => (
              <Chip
                key={one}
                isOn={answers.bleeding === one}
                onClick={() => set({ bleeding: answers.bleeding === one ? null : one })}
              >
                {t("en", `cycle.bleeding.${one}`)}
              </Chip>
            ))}
          </Group>
          <Group title="cycle.day.body">
            {CycleBody.options.map((one) => (
              <Chip
                key={one}
                isOn={answers.body.includes(one)}
                onClick={() => set({ body: toggle(answers.body, one) })}
              >
                {t("en", `cycle.body.${one}`)}
              </Chip>
            ))}
          </Group>
          <Group title="cycle.day.mood">
            {CycleMood.options.map((one) => (
              <Chip
                key={one}
                isOn={answers.mood.includes(one)}
                onClick={() => set({ mood: toggle(answers.mood, one) })}
              >
                {t("en", `cycle.mood.${one}`)}
              </Chip>
            ))}
          </Group>
          <Group title="cycle.day.pain">
            {PAIN.map((score) => {
              const words = pain(score);
              return (
                <Chip
                  key={score}
                  className={words ? "px-4" : "px-2"}
                  isOn={answers.pain === score}
                  onClick={() => set({ pain: answers.pain === score ? null : score })}
                >
                  {score}
                  {words ? ` ${t("en", words)}` : null}
                </Chip>
              );
            })}
          </Group>
        </fieldset>
        <Said failed={outcome?.failed ?? false}>
          {outcome ? (outcome.text ? t("en", outcome.text) : (outcome.words ?? null)) : null}
        </Said>
        {outcome?.theirs ? (
          <div className="mt-2">
            <Text>{t("en", "form.clash.there", { value: inShort(outcome.theirs) })}</Text>
            <button
              type="button"
              onClick={() => {
                forget();
                setOutcome(null);
              }}
              className={`mt-2 ${SECOND_BUTTON}`}
            >
              {t("en", "form.clash.theirs")}
            </button>
          </div>
        ) : null}
        <div className="mt-4">
          <button type="button" disabled={busy} onClick={() => void save()} className={MAIN_BUTTON}>
            {t("en", busy ? "form.saving" : "cycle.day.save")}
          </button>
        </div>
        {saved && !busy ? (
          <div className="mt-4">
            <AskFirst
              key={saved.id}
              open={t("en", "cycle.day.delete")}
              title={t("en", "cycle.day.delete.title")}
              yes={t("en", "cycle.day.delete")}
              no={t("en", "cycle.delete.no")}
              failed={t("en", "cycle.delete.failed")}
              onYes={() => remove(saved.id)}
            >
              <Text>{t("en", "cycle.day.delete.about")}</Text>
            </AskFirst>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
