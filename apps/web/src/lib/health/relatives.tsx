"use client";

// Screen 7. Each relative is an entry that is saved on its own, without any name.

import { type CopyKey, t } from "@familia/copy";
import {
  type FamilyCondition,
  type FamilyHistoryEntry,
  type NoneStatement,
  type NoValue,
  type Relative,
} from "@familia/domain";
import { healthProfileProblem, isNotFound } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { type FormEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDraft } from "@/lib/drafts";
import { type FieldProblem, goToProblem, Labelled } from "@/lib/field";
import { FocusedTitle } from "@/lib/focused-title";
import { Choice, NO_VALUE, TypedField } from "@/lib/health/fields";
import { type HealthForm, NOTHING, type Typed } from "@/lib/health/form";
import { useHealth } from "@/lib/health/use-health";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { QuestionsProps } from "@/lib/health/questions";
import type { Route } from "next";

const RELATIVES: Relative[] = [
  ...(["mother", "father", "sister", "brother", "daughter", "son"] as const),
  ...(["parent", "sibling", "child"] as const),
];
const CANCERS: FamilyCondition[] = ["breast", "ovarian", "colorectal"];
const OLDEST = 120;

/** "Mother, Breast cancer. Found at age 50" */
export function entryInWords({ relative, condition, ageAtDiagnosis: age }: FamilyHistoryEntry) {
  const parts = [t("en", `health.relative.${relative}`), t("en", `health.relative.${condition}`)];
  const ageText =
    age === null
      ? null
      : age === "unknown"
        ? t("en", "health.relatives.ageUnknown")
        : age === "declined"
          ? t("en", "health.relatives.ageDeclined")
          : t("en", "health.relatives.ageValue", { age });
  return { name: parts.join(": "), age: ageText };
}

/**
 * What to say if "I don't know" or "I'd rather not say" goes away, saved or not: it was about all
 * relatives, and now one is listed, or it was about the others, and now none is.
 */
export function goneWith(
  said: HealthForm["familyHistoryNone"],
  { before, now }: { before: number; now: number },
): string | null {
  if ((said !== "unknown" && said !== "declined") || before > 0 === now > 0) return null;
  if (before === 0) {
    const answer = t("en", said === "unknown" ? "health.dontKnow" : "health.ratherNot");
    return t("en", "health.relatives.notForOthers", { answer });
  }
  const answer = t("en", OTHERS[said]);
  return t("en", "health.relatives.notForAll", { answer });
}

const OTHERS = {
  unknown: "health.relatives.othersUnknown",
  declined: "health.relatives.othersDeclined",
} as const satisfies Record<NoValue, CopyKey>;

export function Relatives({ form, set, open, settleAgain, clash }: QuestionsProps) {
  const { profile } = useHealth();
  const entries = profile.familyHistory;
  const [said, setSaid] = useState<{ text: string; failed: boolean } | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const say = (text: string, failed: boolean) => {
    setSaid({ text, failed });
    refocus();
  };
  const isSome = entries.length > 0;
  function onRemoved(now: number) {
    const gone = goneWith(form.familyHistoryNone, { before: entries.length, now });
    say([t("en", "health.relatives.removed"), gone].filter(Boolean).join(" "), false);
  }
  return (
    <>
      <div ref={area}>
        <Said className="mb-2" failed={said?.failed ?? false}>
          {said?.text ?? null}
        </Said>
        {isSome ? (
          <ul className="flex flex-col gap-3">
            {entries.map((entry) => (
              <Entry
                key={entry.id}
                entry={entry}
                onChange={() => open({ form: "relative", id: entry.id })}
                onAsk={settleAgain}
                onFailed={(text) => say(t("en", text), true)}
                onRemoved={onRemoved}
              />
            ))}
          </ul>
        ) : null}
      </div>
      <Choice
        id="familyHistoryNone"
        question={isSome ? "health.relatives.others" : "health.relatives.question"}
        hint="health.relatives.hint"
        options={
          // "None" can't stand beside an entry, but the other two can: about everyone else.
          isSome
            ? [
                { value: "unknown", label: OTHERS.unknown },
                { value: "declined", label: OTHERS.declined },
              ]
            : [{ value: "answered", label: "health.relatives.none" }, ...NO_VALUE]
        }
        value={form.familyHistoryNone === "yes" ? "" : form.familyHistoryNone}
        onChange={(familyHistoryNone) => set({ familyHistoryNone, aboutOthers: isSome })}
      />
      {clash("familyHistoryNone")}
      <button
        type="button"
        onClick={() => open({ form: "relative", id: null })}
        className={`${SECOND_BUTTON} w-full`}
      >
        {t("en", "health.relatives.add")}
      </button>
    </>
  );
}

function Entry({
  entry,
  onChange,
  onAsk,
  onFailed,
  onRemoved,
}: {
  entry: FamilyHistoryEntry;
  onChange: () => void;
  /** It asks if they are sure, or stops asking. */
  onAsk: () => void;
  onFailed: (text: CopyKey) => void;
  /** With how many there are now. */
  onRemoved: (now: number) => void;
}) {
  const { reload } = useHealth();
  const [asks, setAsks] = useState(false);
  const { busy, begin, end } = useSaving(`relative:remove:${entry.id}`);
  const { area, refocus } = useRefocus<HTMLLIElement>();
  const { name, age } = entryInWords(entry);

  async function onRemove() {
    if (!begin()) return;
    const wasOnline = navigator.onLine;
    try {
      await api.deleteFamilyHistory(entry.id);
    } catch (err) {
      // Gone already: that is what they wanted, and maybe their own first try.
      if (!isNotFound(err)) {
        end(false);
        const why = whyNotSurelySaved(err, { wasOnline, failed: "failed", unsure: "unsure" });
        return onFailed(
          why === "unsure" ? "health.relatives.removeUnsure" : "health.relatives.removeFailed",
        );
      }
    }
    const { now } = await reload();
    end(true);
    if (now) onRemoved(now.familyHistory.length);
  }

  const ask = (on: boolean) => {
    setAsks(on);
    onAsk();
    refocus();
  };
  return (
    <li ref={area} className="rounded-md border border-zinc-300 px-3 py-2 text-sm">
      <p className="font-medium">{name}</p>
      {age ? <p>{age}</p> : null}
      {asks ? (
        <div className="mt-2">
          <p data-focus tabIndex={-1} className="outline-none">
            {t("en", "health.relatives.removeSure")}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRemove()}
              className={SECOND_BUTTON}
            >
              {t("en", "record.removeYes")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => ask(false)}
              className={SECOND_BUTTON}
            >
              {t("en", "record.removeNo")}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-6">
          <button
            type="button"
            aria-label={t("en", "health.relatives.changeOne", { entry: name })}
            onClick={onChange}
            className="min-h-11 min-w-11 text-left underline"
          >
            {t("en", "health.change")}
          </button>
          <button
            type="button"
            data-focus
            aria-label={t("en", "health.relatives.removeOne", { entry: name })}
            onClick={() => ask(true)}
            className="min-h-11 min-w-11 text-left underline"
          >
            {t("en", "health.relatives.remove")}
          </button>
        </div>
      )}
    </li>
  );
}

type Form = { relative: Relative | ""; condition: FamilyCondition | ""; age: Typed };
const EMPTY: Form = { relative: "", condition: "", age: NOTHING };

const formOf = ({ relative, condition, ageAtDiagnosis: age }: FamilyHistoryEntry): Form => ({
  relative,
  condition,
  age: typeof age === "number" ? { text: String(age), none: "" } : { text: "", none: age ?? "" },
});

/** Under which what was typed about a relative stays. */
export const relativeKey = (id: string | null) => `relative:${id ?? "new"}`;

/** Adds a relative, or changes one. */
export function RelativeForm({
  id,
  page,
  onSaved,
  onBack,
}: {
  id: string | null;
  /** Where it is, for the message after the page was left. */
  page: Route;
  /** Which statements it ended. */
  onSaved: (ended: NoneStatement[]) => void;
  /** `tried`: as in `RecordInside`. */
  onBack: (tried: boolean) => void;
}) {
  const { profile, reload } = useHealth();
  const entry = profile.familyHistory.find((one) => one.id === id) ?? null;
  const saved = entry ? formOf(entry) : EMPTY;
  const key = relativeKey(id);
  const [form, setForm, forget] = useDraft<Form>(key, saved);
  const { busy, begin, end, draftId, endDraft, isHere, tell } = useSaving(key);
  const tried = useRef(false);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { refocus } = useRefocus<HTMLDivElement>();

  function set(some: Partial<Form>) {
    setForm({ ...form, ...some });
    setProblem(null);
    setError(null);
  }

  function check(): FieldProblem | null {
    if (!form.relative) return { id: "relative", message: t("en", "health.relatives.who.needed") };
    if (!form.condition) {
      return { id: "condition", message: t("en", "health.relatives.which.needed") };
    }
    const text = form.age.text.trim();
    const age = /^\d{1,3}$/.test(text) ? Number(text) : 0;
    if (!text || (age >= 1 && age <= OLDEST)) return null;
    return { id: "age", message: t("en", "health.number.range", { min: 1, max: OLDEST }) };
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = check();
    flushSync(() => {
      setProblem(found);
      setError(null);
    });
    if (found) return goToProblem(found);
    const opener = document.activeElement;
    if (!begin()) return;
    tried.current = true;
    const wasOnline = navigator.onLine;
    const text = form.age.text.trim();
    const all = {
      relative: form.relative as Relative,
      condition: form.condition as FamilyCondition,
      ageAtDiagnosis: form.age.none || (text ? Number(text) : null),
    };
    try {
      if (id) await api.updateFamilyHistory(id, all);
      else await api.addFamilyHistory({ ...all, draftId: draftId(all) });
    } catch (err) {
      const code = await healthProfileProblem(err);
      // The next try is a new one, which they are told.
      if (code === "draft_used") endDraft();
      const known: CopyKey | null = isNotFound(err)
        ? "health.relatives.gone"
        : code === "draft_used"
          ? "health.relatives.usedDraft"
          : code === "too_many_entries"
            ? "health.relatives.tooMany"
            : null;
      const why = (failed: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
      if (isHere()) setError(known ? t("en", known) : why("form.failed", "form.unsure"));
      else {
        tell({
          failed: true,
          text: why("left.health.failed", "left.health.unsure"),
          page: { href: page, name: t("en", "left.health.page") },
        });
      }
      end(false);
      return refocus(opener);
    }
    forget();
    const { ended } = await reload();
    end(true);
    if (isHere()) onSaved(ended);
    else tell({ text: t("en", "left.health.saved") });
  }

  const select = <V extends string>(
    name: "relative" | "condition",
    title: CopyKey,
    options: V[],
  ) => (
    <Labelled id={name} label={t("en", title)} problem={problem}>
      {(box) => (
        <select
          {...box}
          required
          // eslint-disable-next-line security/detect-object-injection -- one of two names
          value={form[name]}
          onChange={(e) => set({ [name]: e.target.value })}
        >
          <option value="">{t("en", "health.relatives.choose")}</option>
          {options.map((one) => (
            <option key={one} value={one}>
              {t("en", `health.relative.${one}` as CopyKey)}
            </option>
          ))}
        </select>
      )}
    </Labelled>
  );

  return (
    <section>
      <FocusedTitle level={2}>
        {t("en", id ? "health.relatives.edit" : "health.relatives.add")}
      </FocusedTitle>
      <form noValidate onSubmit={(e) => void onSubmit(e)} className="mt-4 flex flex-col gap-4">
        <fieldset disabled={busy} className="flex min-w-0 flex-col gap-5">
          {select("relative", "health.relatives.who", RELATIVES)}
          {select("condition", "health.relatives.which", CANCERS)}
          <TypedField
            id="age"
            label="health.relatives.age"
            hint="health.relatives.ageHint"
            value={form.age}
            onChange={(age) => set({ age })}
            problem={problem}
            numeric
          />
        </fieldset>
        {error ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {error}
          </Text>
        ) : null}
        <button type="submit" disabled={busy} className={MAIN_BUTTON}>
          {t("en", busy ? "form.saving" : "action.save")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onBack(tried.current)}
          className={SECOND_BUTTON}
        >
          {t("en", "action.back")}
        </button>
      </form>
    </section>
  );
}
