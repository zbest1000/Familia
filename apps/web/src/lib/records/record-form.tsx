"use client";

import { type CopyKey, t } from "@familia/copy";
import { isConflict, isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, goToProblem, Labelled } from "@/lib/field";
import { FocusedTitle } from "@/lib/focused-title";
import { LoadFailed } from "@/lib/load-failed";
import { CALLS } from "@/lib/records/calls";
import { type FieldSpec, RECORD_FIELDS } from "@/lib/records/fields";
import {
  carryOver,
  dateIn,
  type Form,
  formOf,
  problemOf,
  saysTheSame,
  switchOf,
  textIn,
  toSend,
} from "@/lib/records/form";
import {
  draftKey,
  editPage,
  label,
  listPage,
  newPage,
  type RecordKind,
  recordPage,
  type SavedRecord,
} from "@/lib/records/kinds";
import { allOf } from "@/lib/records/marks";
import { PartialDate } from "@/lib/records/partial-date";
import { SensitiveSwitch } from "@/lib/records/sensitive-switch";
import { useRecord } from "@/lib/records/use-record";
import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { whyNotSaved, whyNotSurelySaved } from "@/lib/why-failed";

import type { EndsAnswers } from "@familia/domain";
import type { Route } from "next";

/** What was typed, and into what. */
type Draft = {
  form: Form;
  /** The form as it was before, so that it is known what they changed. */
  base: Form;
  /** `updatedAt` of the record that it began with. */
  since: string | null;
};

const NEEDED: Record<RecordKind, CopyKey> = {
  conditions: "form.onlyName",
  medications: "form.onlyName",
  allergies: "form.onlyNameAndType",
  vaccines: "form.onlyName",
  visits: "form.onlyType",
};

/** For the form inside another page, which stays: see `AddRecord`. */
type Inside = {
  /** Another draft than the one of the page for a new record. */
  slot?: string;
  /** What stands in it already. Nothing of it is saved before they save the form. */
  start?: { name: string; sensitive: boolean };
  /** Where the form is, for the message after the page was left. */
  page: Route;
  onSaved: () => void;
  /**
   * Back without saving. What was typed stays. `tried`: they tried to save it, so it may be
   * there although no answer came.
   */
  onBack: (tried: boolean) => void;
};

/** The form for a new record inside another page. Its title gets the focus. */
export function AddRecord({ kind, ...inside }: { kind: RecordKind } & Inside) {
  return (
    <section>
      <FocusedTitle level={2}>{t("en", label(kind, "add"))}</FocusedTitle>
      <RecordForm kind={kind} id={inside.slot ?? "new"} record={null} inside={inside} />
    </section>
  );
}

export function NewRecord({ kind }: { kind: RecordKind }) {
  return (
    <Frame kind={kind} title="add">
      <RecordForm kind={kind} id="new" record={null} />
    </Frame>
  );
}

export function EditRecord({ kind, id }: { kind: RecordKind; id: string }) {
  const { loaded, retry } = useRecord(kind, id);
  const [draft] = useDraft<Draft | null>(draftKey(kind, id), null);
  const isGone = loaded.is === "gone";
  return (
    <Frame kind={kind} title="edit">
      {loaded.is === "here" || (isGone && draft) ? (
        <RecordForm kind={kind} id={id} record={isGone ? null : loaded.record} />
      ) : loaded.is === "failed" ? (
        <LoadFailed className="mt-6" message={t("en", "records.oneLoadFailed")} onRetry={retry} />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t("en", isGone ? "record.gone" : "state.loading")}
        </Text>
      )}
    </Frame>
  );
}

/** Around a form and what is there before it, so that its title keeps the focus. */
function Frame({
  kind,
  title,
  children,
}: {
  kind: RecordKind;
  title: "add" | "edit";
  children: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", label(kind, title))}</Heading>
      {children}
      <Link href={listPage(kind)} className="mt-4 inline-flex min-h-11 items-center underline">
        {allOf(kind)}
      </Link>
    </main>
  );
}

/** What stands above the buttons after it could not simply be saved. */
type Outcome = { text: string; addedAndChanged?: true } | null;

/**
 * One form for a new record and for a saved one. `record` is null for a new one, and for one
 * that was removed while they typed: that can only be added again, as a new one.
 *
 * Saving a change first looks at the record again. If it says something else than when they
 * began, nothing is saved: they see what is new together with their own changes.
 */
function RecordForm({
  kind,
  id,
  record: loaded,
  inside,
}: {
  kind: RecordKind;
  id: string;
  record: SavedRecord | null;
  inside?: Inside;
}) {
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const [calls, fields] = [CALLS[kind], RECORD_FIELDS[kind]];
  const isNew = id === "new" || inside !== undefined;
  const key = draftKey(kind, id);
  const router = useRouter();
  const [draft, setDraft, forget] = useDraft<Draft | null>(key, null);
  const { busy, begin, end, draftId, endDraft, isHere, tell } = useSaving(key);
  const [record, setRecord] = useState(loaded);
  const isGone = !isNew && record === null;
  const empty = useMemo(() => formOf(kind, record), [kind, record]);
  const start = inside?.start;
  const saved = start
    ? { ...empty, texts: { ...empty.texts, name: start.name }, sensitive: start.sensitive }
    : empty;
  const isOlder = draft !== null && record !== null && draft.since !== record.updatedAt;
  const form = !draft
    ? saved
    : isOlder
      ? carryOver(kind, draft.form, draft.base, saved)
      : draft.form;
  // Then it was their own change, of which the answer was lost.
  const isSavedAlready = isOlder && saysTheSame(kind, draft.form, saved);
  useEffect(() => {
    if (isSavedAlready) forget();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `forget` is new each time
  }, [isSavedAlready]);

  // Inside another page there can be a second form with the same fields.
  const own = useId();
  const idOf = (field: string) => (inside ? `${own}-${field}` : field);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(
    isGone
      ? { text: t("en", "form.gone") }
      : isOlder && !isSavedAlready
        ? { text: t("en", "form.changedElsewhere") }
        : null,
  );
  const tried = useRef(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  function set(some: Partial<Form>) {
    const next = { ...form, ...some };
    setProblem(null);
    // What it says about a removed record goes on being so.
    if (!isGone) setOutcome(null);
    // Nothing of theirs is in it any more: what they write next is something else.
    if (!isGone && JSON.stringify({ ...next, chosen: false }) === JSON.stringify(saved)) endDraft();
    // Not if they have only used the switch: then the word list leaves it alone from now on.
    if (!isGone && JSON.stringify(next) === JSON.stringify(saved)) setDraft(null);
    else setDraft({ form: next, base: saved, since: record?.updatedAt ?? null });
  }

  const setText = (name: string, value: string) => set({ texts: { ...form.texts, [name]: value } });

  /** Sends it. Gives the ID of the saved record and what it ended, or why it was not sent. */
  async function save(onSend: () => void): Promise<({ id: string } & EndsAnswers) | "changed"> {
    if (record) {
      const now = await calls.get(id);
      if (now.updatedAt !== record.updatedAt) {
        if (saysTheSame(kind, form, formOf(kind, now))) return { id };
        // Also if they left the page: then the next look at it says so.
        setDraft({ form, base: saved, since: record.updatedAt });
        setRecord(now);
        return "changed";
      }
      onSend();
      return calls.update(id, toSend(kind, form, record));
    }
    const all = toSend(kind, form, null);
    onSend();
    return calls.add({ ...all, draftId: draftId(all) });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = problemOf(kind, form, saved);
    flushSync(() => {
      setProblem(found);
      if (!isGone) setOutcome(null);
    });
    if (found) return goToProblem({ ...found, id: idOf(found.id) });
    const opener = document.activeElement;
    if (!begin()) return;
    tried.current = true;
    const wasOnline = navigator.onLine;
    let sent = false;
    const failed = (here: Outcome, left: string) => {
      if (isHere()) setOutcome(here);
      else {
        const href = inside?.page ?? (isNew ? newPage(kind) : editPage(kind, id));
        tell({ failed: true, text: left, page: { href, name: t("en", "left.record.page") } });
      }
      end(false);
      refocus(opener);
    };
    try {
      const result = await save(() => (sent = true));
      if (result === "changed") {
        return failed({ text: t("en", "form.changedElsewhere") }, t("en", "left.record.changed"));
      }
      forget();
      end(true);
      // The page around it says so itself, and also what the record ended.
      if (inside && isHere()) return inside.onSaved();
      const { endedAnswers = [] } = result;
      tell({ text: t("en", endedAnswers.length > 0 ? "left.record.ended" : "left.record.saved") });
      if (isHere()) router.replace(recordPage(kind, result.id));
    } catch (err) {
      if (record && isNotFound(err)) {
        setDraft({ form, base: saved, since: record.updatedAt });
        setRecord(null);
        return failed({ text: t("en", "form.gone") }, t("en", "left.record.changed"));
      }
      if (!record && isConflict(err)) {
        return failed(
          { text: t("en", "form.addedAndChanged"), addedAndChanged: true },
          t("en", "left.record.changed"),
        );
      }
      const why = (no: CopyKey, unsure: CopyKey) =>
        sent
          ? whyNotSurelySaved(err, { wasOnline, failed: t("en", no), unsure: t("en", unsure) })
          : whyNotSaved(err, t("en", no));
      failed(
        { text: why("form.failed", "form.unsure") },
        why("left.record.failed", "left.record.unsure"),
      );
    }
  }

  /** The way out: nothing of it is kept, and nothing asks when the tab is closed. */
  function onDiscard() {
    forget();
    endDraft();
    if (inside) return inside.onBack(tried.current);
    router.replace(record ? recordPage(kind, id) : listPage(kind));
  }

  const { on, suggested } = switchOf(form, saved);
  return (
    <div ref={area}>
      <Text emphasis="secondary" className="mt-2">
        {/* eslint-disable-next-line security/detect-object-injection -- one of five names */}
        {t("en", NEEDED[kind])}
      </Text>
      {/* noValidate: the browser would say what is missing in its own words. */}
      <form noValidate onSubmit={(e) => void onSubmit(e)} className="mt-6 flex flex-col gap-4">
        {/* Not while it saves: what is saved is always what is on the page. */}
        <fieldset disabled={busy} className="min-w-0">
          <Card className="flex flex-col gap-5">
            {fields.map((field) => (
              <OneField
                key={field.name}
                id={idOf(field.name)}
                field={field}
                form={form}
                savedValue={isNew ? "" : String(record ? Reflect.get(record, field.name) : "")}
                problem={problem && { ...problem, id: idOf(problem.id) }}
                onText={(value) => setText(field.name, value)}
                onDate={(value) => set({ dates: { ...form.dates, [field.name]: value } })}
              />
            ))}
            <SensitiveSwitch
              on={on}
              suggested={suggested}
              onChange={(sensitive) => set({ sensitive, chosen: true })}
            />
          </Card>
        </fieldset>

        {outcome ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {outcome.text}
          </Text>
        ) : null}
        <button type="submit" disabled={busy} className={MAIN_BUTTON}>
          {t("en", busy ? "form.saving" : isGone ? "form.addAsNew" : "action.save")}
        </button>
        {draft ? (
          <button
            type="button"
            disabled={busy}
            onClick={onDiscard}
            className={`${SECOND_BUTTON} bg-white`}
          >
            {t("en", isGone ? "form.letGo" : "form.discard")}
          </button>
        ) : null}
        {inside ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => inside.onBack(tried.current)}
            className={`${SECOND_BUTTON} bg-white`}
          >
            {t("en", "action.back")}
          </button>
        ) : null}
      </form>
    </div>
  );
}

function OneField({
  id,
  field,
  form,
  savedValue,
  problem,
  onText,
  onDate,
}: {
  id: string;
  field: FieldSpec;
  form: Form;
  /** What the record has, for choices that only a source makes. */
  savedValue: string;
  problem: FieldProblem | null;
  onText: (value: string) => void;
  onDate: (value: Form["dates"][string]) => void;
}) {
  const { type, name } = field;
  const [text, hint] = [t("en", field.label), field.hint && t("en", field.hint)];
  if (type === "date" || type === "time") {
    return (
      <PartialDate
        id={id}
        label={text}
        value={dateIn(form, name)}
        onChange={onDate}
        problem={problem}
        withTime={type === "time"}
      />
    );
  }
  if (type === "text") {
    return (
      <Field
        id={id}
        label={text}
        hint={hint}
        required={Boolean(field.needed)}
        autoComplete="off"
        value={textIn(form, name)}
        onChange={onText}
        problem={problem}
        {...(field.rows && { rows: field.rows })}
      />
    );
  }
  const unanswered =
    type === "choice" && field.unanswered
      ? field.unanswered
      : type === "status" && savedValue === "unknown"
        ? "form.notAnsweredOrNotSure"
        : "form.notAnswered";
  return (
    <Labelled id={id} label={text} hint={hint} problem={problem}>
      {(box) => (
        <select
          {...box}
          required={type === "choice" && Boolean(field.needed)}
          value={textIn(form, name)}
          onChange={(e) => onText(e.target.value)}
        >
          <option value="">{t("en", unanswered)}</option>
          {field.choices
            .filter(({ value, onlyIfSaved }) => !onlyIfSaved || value === savedValue)
            .map(({ value, label: choice }) => (
              <option key={value} value={value}>
                {t("en", choice)}
              </option>
            ))}
        </select>
      )}
    </Labelled>
  );
}
