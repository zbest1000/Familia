"use client";

import { t } from "@familia/copy";
import { TEXT_LIMITS } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState, type FormEvent } from "react";

import { api } from "@/lib/api";
import { Field, type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { useRefocus } from "@/lib/refocus";
import { whyFailed } from "@/lib/why-failed";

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
          className="w-56 max-w-full rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm"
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

export default function CheckInPage() {
  const [physical, setPhysical] = useState<Answer>();
  const [mental, setMental] = useState<Answer>();
  const [energy, setEnergy] = useState<Answer>();
  const [pain, setPain] = useState<Answer>();
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [freeText, setFreeText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();
  /** They tried to save it with nothing in it. */
  const [tried, setTried] = useState(false);

  const nothing =
    [physical, mental, energy, pain].every((answer) => answer === undefined) &&
    symptoms.length === 0 &&
    !freeText.trim();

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
    setBusy(true);
    try {
      await api.submitCheckIn({
        physical,
        mental,
        energy,
        pain,
        symptoms,
        freeText: freeText.trim() || undefined,
      });
      setDone(true);
    } catch (err) {
      setError(whyFailed(err, t("en", "checkin.failed")));
    } finally {
      setBusy(false);
      refocus(opener);
    }
  }

  function toggleSymptom(s: string) {
    setSymptoms((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  }

  if (done) {
    return (
      <main ref={area} className="mx-auto max-w-md px-4 py-12">
        <Heading level={1} data-focus tabIndex={-1} className="outline-none">
          {t("en", "checkin.savedTitle")}
        </Heading>
        <Card role="status" className="mt-6">
          <Text emphasis="secondary">{t("en", "checkin.saved")}</Text>
          <a
            href="/home"
            className="mt-4 inline-block rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Go home
          </a>
        </Card>
      </main>
    );
  }

  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <Heading level={1}>{t("en", "checkin.title")}</Heading>
        <a href="/home" className="text-xs text-zinc-500 underline">
          Home
        </a>
      </div>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "checkin.intro")}
      </Text>

      <Card className="mt-6">
        <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
          <Question id="physical" label="Physical" value={physical} onChange={setPhysical} />
          <Question id="mental" label="Mental" value={mental} onChange={setMental} />
          <Question id="energy" label="Energy" value={energy} onChange={setEnergy} />
          <Question
            id="pain"
            label="Pain"
            hint={t("en", "checkin.pain.scale")}
            scores={PAIN_SCORES}
            value={pain}
            onChange={setPain}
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
                  className={`rounded-full px-3 py-1 text-xs ${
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
            onChange={setFreeText}
            problem={problem}
          />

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

          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {busy ? "Saving…" : "Save check-in"}
          </button>
        </form>
      </Card>
    </main>
  );
}
