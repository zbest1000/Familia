"use client";

import { type CopyKey, t } from "@familia/copy";
import {
  changedSince,
  healthProfileProblem,
  isNotFound,
  mayHaveWorked,
  savedAlready,
} from "@familia/sdk";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, findHalfFilled, goToProblem } from "@/lib/field";
import { useUnits } from "@/lib/health/unsaved";
import { LoadFailed } from "@/lib/load-failed";
import {
  catchUp,
  changesIn,
  type Draft,
  emptyForm,
  type Form,
  formOf,
  type Part,
  problemOf,
  saysTheSame,
  toSend,
} from "@/lib/measurements/form";
import { dayInWords, editPage, KINDS, LIST, NEW, valueInWords } from "@/lib/measurements/words";
import { KindHead } from "@/lib/record-looks";
import { todayHere } from "@/lib/records/dates";
import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { Measurement } from "@familia/domain";

const draftKey = (id: string) => `measurement:${id}`;

export function NewMeasurement() {
  return (
    <Frame title="measurements.add">
      <MeasurementForm id="new" saved={null} />
    </Frame>
  );
}

type Loaded = { is: "loading" | "failed" | "gone" } | { is: "here"; saved: Measurement };

export function EditMeasurement({ id }: { id: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ is: "loading" });
  const [draft] = useDraft<Draft | null>(draftKey(id), null);
  const load = useCallback(async () => {
    try {
      setLoaded({ is: "here", saved: await api.getMeasurement(id) });
    } catch (err) {
      setLoaded({ is: isNotFound(err) ? "gone" : "failed" });
    }
  }, [id]);
  useEffect(() => void load(), [load]);

  function onRetry() {
    setLoaded({ is: "loading" });
    void load();
  }

  return (
    <Frame title="measurements.edit">
      {loaded.is === "here" || (loaded.is === "gone" && draft) ? (
        <MeasurementForm id={id} saved={loaded.is === "here" ? loaded.saved : null} />
      ) : loaded.is === "failed" ? (
        <LoadFailed className="mt-6" message={t("en", "records.oneLoadFailed")} onRetry={onRetry} />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t("en", loaded.is === "gone" ? "record.notFound" : "state.loading")}
        </Text>
      )}
    </Frame>
  );
}

/** Around a form and what is there before it, so that its title keeps the focus. */
function Frame({ title, children }: { title: CopyKey; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <KindHead kind="measurements">
        <Heading level={1}>{t("en", title)}</Heading>
      </KindHead>
      {children}
      <Link href={LIST} className="mt-4 inline-flex min-h-11 items-center underline">
        {t("en", "measurements.all")}
      </Link>
    </main>
  );
}

/**
 * For a new one, and to change a saved one. `saved` is null for a new one, and for one that was
 * removed while they typed: that can only be added again.
 *
 * If it was changed somewhere else meanwhile, they keep what they changed, and the rest is as it
 * is there now. Where both changed the same, they see what it says there before they replace it.
 */
function MeasurementForm({ id, saved: loaded }: { id: string; saved: Measurement | null }) {
  const key = draftKey(id);
  const isNew = id === "new";
  const units = useUnits();
  const router = useRouter();
  const [saved, setSaved] = useState(loaded);
  const isGone = !isNew && saved === null;
  const start = saved ? formOf(saved) : emptyForm(units === "metric" ? "kg" : "lb");
  const [draft, setDraft, forget, draftNow] = useDraft<Draft | null>(key, null);
  const { form, both, clashes } =
    draft && saved
      ? catchUp(draft, saved.updatedAt, start)
      : { form: draft?.form ?? start, both: [], clashes: [] };
  const { busy, begin, end, draftId, endDraft, isHere, tell } = useSaving(key);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLFormElement>(null);
  const { refocus } = useRefocus<HTMLDivElement>();

  const isOlder = saved !== null && draft !== null && draft.since !== saved.updatedAt;
  // Then it was their own change, of which the answer was lost.
  const isSavedAlready = isOlder && saysTheSame(form, start);
  useEffect(() => {
    if (isSavedAlready) forget();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `forget` is new each time
  }, [isSavedAlready]);

  function set(some: Partial<Form>) {
    const next = { ...form, ...some };
    setProblem(null);
    setError(null);
    if (!isGone && JSON.stringify(next) === JSON.stringify(start)) setDraft(null);
    else {
      const since = saved?.updatedAt ?? null;
      setDraft({ form: next, base: start, since, ...(both.length > 0 && { both }) });
    }
  }

  /** Gives why it was not saved, if there is something to say that is not in the form. */
  async function save(): Promise<string | null> {
    if (!saved) {
      try {
        await api.addMeasurement({ ...toSend(form), draftId: draftId(form, { untilSaved: true }) });
        return null;
      } catch (err) {
        if (await savedAlready(err)) {
          // The next try is another one, which they are told.
          endDraft();
          return t("en", "measurements.savedAlready");
        }
        const isFull = (await healthProfileProblem(err)) === "too_many_entries";
        if (isFull) return t("en", "measurements.tooMany");
        throw err;
      }
    }
    try {
      const change = { ...changesIn(form, start), ifUpdatedAt: saved.updatedAt };
      await api.updateMeasurement(id, change);
      return null;
    } catch (err) {
      const now = (await changedSince(err)) as Measurement | null;
      const isRemoved = isNotFound(err);
      if (!now && !isRemoved) throw err;
      const mine: Draft = { form, base: start, since: saved.updatedAt, both };
      if (now) {
        const nowSaved = formOf(now);
        // It says so already: their own change, of which the answer was lost.
        if (saysTheSame(catchUp(mine, now.updatedAt, nowSaved).form, nowSaved)) return null;
      }
      if (draftNow() === draft) setDraft(mine);
      setSaved(now);
      return "";
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = (area.current && findHalfFilled(area.current)) ?? problemOf(form);
    flushSync(() => {
      setProblem(found);
      setError(null);
    });
    if (found) return goToProblem(found);
    const opener = document.activeElement;
    if (!begin()) return;
    const wasOnline = navigator.onLine;
    const failed = (here: string, left: string) => {
      if (isHere()) setError(here || null);
      else {
        const page = { href: isNew ? NEW : editPage(id), name: t("en", "left.record.page") };
        tell({ failed: true, text: left, page });
      }
      end(false);
      refocus(opener);
    };
    try {
      const refused = await save();
      if (refused !== null) return failed(refused, t("en", "left.record.failed"));
      if (draftNow() === draft) forget();
      end(true);
      tell({ text: t("en", "left.record.saved") });
      if (isHere()) router.replace(LIST);
    } catch (err) {
      const why = (no: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", no), unsure: t("en", unsure) });
      failed(why("form.failed", "form.unsure"), why("left.record.failed", "left.record.unsure"));
    }
  }

  async function onRemove(): Promise<string | null> {
    const wasOnline = navigator.onLine;
    try {
      await api.deleteMeasurement(id);
    } catch (err) {
      // Gone already: that is what they wanted, and maybe their own first try.
      if (!isNotFound(err)) {
        if (!wasOnline || !mayHaveWorked(err)) throw err;
        const isThere = await api.getMeasurement(id).then(
          () => true,
          (now: unknown) => (isNotFound(now) ? false : null),
        );
        if (isThere !== false) {
          return t("en", isThere ? "record.removeNotYet" : "record.removeUnsure");
        }
      }
    }
    forget();
    tell({ text: t("en", "left.removal.done") });
    if (isHere()) router.replace(LIST);
    return null;
  }

  return (
    <>
      <form ref={area} noValidate onSubmit={(e) => void onSubmit(e)} className="mt-6">
        {isGone || (isOlder && !isSavedAlready) || clashes.length > 0 ? (
          <div role="alert" className="mb-4 rounded-2xl border border-ink-300 p-4">
            {isGone || clashes.length === 0 ? (
              <Text>{t("en", isGone ? "measurements.gone" : "measurements.changedElsewhere")}</Text>
            ) : null}
            {saved && clashes.length > 0 ? <Clashes saved={saved} parts={clashes} /> : null}
          </div>
        ) : null}
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-5">
          <KindField form={form} set={set} isFixed={saved !== null} />
          <ReadingFields form={form} set={set} problem={problem} />
          <Field
            id="date"
            label={t("en", "measurements.date")}
            type="date"
            min="1900-01-01"
            max={todayHere()}
            value={form.date}
            onChange={(date) => set({ date })}
            problem={problem}
          />
          <Field
            id="notes"
            label={t("en", "measurements.notes")}
            hint={t("en", "measurements.notes.hint")}
            rows={2}
            value={form.notes}
            onChange={(notes) => set({ notes })}
            problem={problem}
          />
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}
          <div>
            <button type="submit" className={MAIN_BUTTON}>
              {t("en", busy ? "form.saving" : isGone ? "form.addAsNew" : "action.save")}
            </button>
          </div>
        </fieldset>
      </form>
      {saved ? (
        <div className="mt-4">
          <AskFirst
            open={t("en", "record.remove")}
            title={t("en", "measurements.removeTitle")}
            yes={t("en", "record.removeYes")}
            no={t("en", "record.removeNo")}
            failed={t("en", "record.removeFailed")}
            onYes={onRemove}
          >
            <Text>{t("en", "record.removeAbout")}</Text>
          </AskFirst>
        </div>
      ) : null}
    </>
  );
}

/** What is saved where they changed the same thing. It is here until they save or take it over. */
function Clashes({ saved, parts }: { saved: Measurement; parts: Part[] }) {
  const { locale } = useDates();
  const { reading, measuredOn, notes } = saved;
  const words: Record<Part, string> = {
    reading: valueInWords(reading),
    measuredOn: dayInWords(locale, measuredOn),
    notes: notes ?? t("en", "measurements.clash.noNote"),
  };
  return (
    <>
      <Text>{t("en", "measurements.clash")}</Text>
      {parts.map((part) => (
        <Text key={part} className="mt-2 whitespace-pre-wrap font-medium [overflow-wrap:anywhere]">
          {/* eslint-disable-next-line security/detect-object-injection -- one of three names */}
          {words[part]}
        </Text>
      ))}
    </>
  );
}

type Fields = { form: Form; set: (some: Partial<Form>) => void };

const ROW = "flex min-h-11 items-center gap-3 py-1";

/** The kind of a saved one stays: a weight can't become a blood pressure. */
export function KindField({ form, set, isFixed }: Fields & { isFixed: boolean }) {
  if (isFixed) {
    return <p className="text-lg font-medium">{t("en", `measurements.kind.${form.kind}`)}</p>;
  }
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium">{t("en", "measurements.kind")}</legend>
      {KINDS.map((kind) => (
        <label key={kind} className={ROW}>
          <input
            type="radio"
            name="kind"
            className="h-5 w-5 shrink-0"
            checked={form.kind === kind}
            onChange={() => set({ kind })}
          />
          {t("en", `measurements.kind.${kind}`)}
        </label>
      ))}
    </fieldset>
  );
}

export function ReadingFields({ form, set, problem }: Fields & { problem: FieldProblem | null }) {
  const whole = (id: "systolic" | "diastolic" | "perMinute") => (
    <Field
      key={id}
      id={id}
      label={t("en", `measurements.${id}`)}
      hint={t("en", `measurements.${id}.hint`)}
      inputMode="numeric"
      autoComplete="off"
      // eslint-disable-next-line security/detect-object-injection -- one of three names
      value={form[id]}
      onChange={(value) => set({ [id]: value })}
      problem={problem}
    />
  );
  if (form.kind === "heart_rate") return whole("perMinute");
  if (form.kind === "blood_pressure") return <>{[whole("systolic"), whole("diastolic")]}</>;
  return (
    <>
      <Field
        id="weight"
        label={t("en", "measurements.weight")}
        inputMode="decimal"
        autoComplete="off"
        value={form.weight}
        onChange={(weight) => set({ weight })}
        problem={problem}
      />
      <fieldset className="min-w-0">
        <legend className="text-sm font-medium">{t("en", "measurements.unit")}</legend>
        <div className="flex flex-wrap gap-x-6">
          {(["kg", "lb"] as const).map((unit) => (
            <label key={unit} className={ROW}>
              <input
                type="radio"
                name="unit"
                className="h-5 w-5 shrink-0"
                checked={form.unit === unit}
                onChange={() => set({ unit })}
              />
              {t("en", `measurements.unit.${unit}`)}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
