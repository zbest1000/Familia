"use client";

import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { MAIN_BUTTON, MAIN_LINK } from "@/lib/buttons";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { CopyKey } from "@familia/copy";

const SYMPTOM_CHIPS = [
  "headache",
  "nausea",
  "fatigue",
  "anxious",
  "low mood",
  "joint pain",
  "back pain",
  "insomnia",
  "dizziness",
  "shortness of breath",
];

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ value: n, label: `${n}/10` }));

const PAIN_SCORES = [
  { value: 0, label: t("en", "checkin.pain.none") },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ value: n, label: String(n) })),
  { value: 10, label: t("en", "checkin.pain.worst") },
];

/** Undefined until the person answers. A slider would always stand somewhere. */
type Answer = number | undefined;

function Question({
  id,
  label,
  hint,
  scores = SCORES,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  scores?: typeof SCORES;
  value: Answer;
  onChange: (answer: Answer) => void;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
        <label htmlFor={id}>{label}</label>
        <select
          id={id}
          value={value ?? ""}
          // 0 is an answer.
          onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className="min-h-11 w-56 max-w-full rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm"
        >
          <option value="">{t("en", "checkin.notAnswered")}</option>
          {scores.map((score) => (
            <option key={score.value} value={score.value}>
              {score.label}
            </option>
          ))}
        </select>
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-xs text-zinc-600">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type CheckIn = {
  physical: Answer;
  mental: Answer;
  energy: Answer;
  pain: Answer;
  symptoms: string[];
  freeText: string;
};

const EMPTY: CheckIn = {
  physical: undefined,
  mental: undefined,
  energy: undefined,
  pain: undefined,
  symptoms: [],
  freeText: "",
};

const isNothing = ({ physical, mental, energy, pain, symptoms, freeText }: CheckIn) =>
  [physical, mental, energy, pain].every((answer) => answer === undefined) &&
  symptoms.length === 0 &&
  !freeText.trim();

export default function CheckInPage() {
  const [draft, setDraft, forget] = useDraft("check-in", EMPTY);
  const { physical, mental, energy, pain, symptoms, freeText } = draft;
  const { busy, begin, end, draftId, tried: tries, endDraft, isHere, tell } = useSaving("check-in");
  const set = (some: Partial<CheckIn>) => {
    const next = { ...draft, ...some };
    setDraft(next);
    if (isNothing(next)) endDraft();
  };
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();
  /** They tried to save it with nothing in it. */
  const [tried, setTried] = useState(false);

  const nothing = isNothing(draft);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTried(nothing);
    setError(null);
    const found = findProblem([
      {
        id: "note",
        label: t("en", "checkin.note"),
        value: freeText,
        limit: TEXT_LIMITS.checkInNote,
      },
    ]);
    setProblem(found);
    if (found) goToProblem(found);
    if (nothing || found) return;
    const opener = document.activeElement;
    if (!begin()) return;
    let saved = false;
    const wasOnline = navigator.onLine;
    const answers = {
      physical,
      mental,
      energy,
      pain,
      // In one order, so that the same ones are the same answers.
      symptoms: [...symptoms].sort(),
      freeText: freeText.trim() || undefined,
    };
    const id = draftId(answers);
    try {
      await api.submitCheckIn({ ...answers, draftId: id, draftTry: tries().length });
      saved = true;
      forget();
      if (isHere()) setDone(true);
      else tell({ text: t("en", "checkin.saved") });
    } catch (err) {
      const why = (failed: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
      if (isHere()) setError(why("checkin.failed", "checkin.unsure"));
      else {
        tell({
          failed: true,
          text: why("left.checkIn.failed", "left.checkIn.unsure"),
          page: { href: "/checkin", name: t("en", "left.checkIn.page") },
        });
      }
    } finally {
      end(saved);
      refocus(opener);
    }
  }

  function toggleSymptom(s: string) {
    set({ symptoms: symptoms.includes(s) ? symptoms.filter((x) => x !== s) : [...symptoms, s] });
  }

  if (done) {
    return (
      <main ref={area} className="mx-auto max-w-md px-4 py-12">
        <Heading level={1} data-focus tabIndex={-1} className="outline-none">
          {t("en", "checkin.savedTitle")}
        </Heading>
        <Card role="status" className="mt-6">
          <Text emphasis="secondary">{t("en", "checkin.saved")}</Text>
          <Link href="/home" className={`mt-4 ${MAIN_LINK}`}>
            Go home
          </Link>
        </Card>
      </main>
    );
  }

  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "checkin.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "checkin.intro")}
      </Text>

      <Card className="mt-6">
        <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
          {/* Not while it saves: what is saved is always what is on the page. */}
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
            <Question
              id="physical"
              label="Physical"
              value={physical}
              onChange={(v) => set({ physical: v })}
            />
            <Question
              id="mental"
              label="Mental"
              value={mental}
              onChange={(v) => set({ mental: v })}
            />
            <Question
              id="energy"
              label="Energy"
              value={energy}
              onChange={(v) => set({ energy: v })}
            />
            <Question
              id="pain"
              label="Pain"
              hint={t("en", "checkin.pain.scale")}
              scores={PAIN_SCORES}
              value={pain}
              onChange={(v) => set({ pain: v })}
            />

            <div>
              <Text className="text-sm">Anything in particular?</Text>
              <div className="mt-2 flex flex-wrap gap-2">
                {SYMPTOM_CHIPS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={symptoms.includes(s)}
                    onClick={() => toggleSymptom(s)}
                    className={`min-h-11 rounded-full px-4 py-1 text-sm ${
                      symptoms.includes(s)
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "border border-zinc-300 dark:border-zinc-700"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <Field
              id="note"
              label={t("en", "checkin.note")}
              rows={3}
              value={freeText}
              onChange={(v) => set({ freeText: v })}
              problem={problem}
            />
          </fieldset>

          {tried && nothing ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {t("en", "checkin.nothing")}
            </Text>
          ) : null}
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}

          <button type="submit" disabled={busy} className={MAIN_BUTTON}>
            {busy ? "Saving…" : "Save check-in"}
          </button>
        </form>
      </Card>
    </main>
  );
}
