"use client";

import { type CopyKey, t } from "@familia/copy";
import { changedSince, isNotFound, savedAlready } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { FromCareTeam } from "@/lib/care-team/from-care-team";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, goToProblem, Labelled } from "@/lib/field";
import { FocusedTitle } from "@/lib/focused-title";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { CALLS } from "@/lib/records/calls";
import { type FieldSpec, RECORD_FIELDS } from "@/lib/records/fields";
import {
  carryOver,
  changedNames,
  clashesOf,
  dateIn,
  type Form,
  formOf,
  onClock,
  problemOf,
  saysTheSame,
  switchOf,
  textIn,
  toSend,
  withFieldOf,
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
import { EarlierChanges, SavedAlready } from "@/lib/records/saved-already";
import { SensitiveSwitch } from "@/lib/records/sensitive-switch";
import { inWords } from "@/lib/records/show";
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
  /**
   * The names of fields that were changed here and also somewhere else, of which they haven't
   * chosen yet which one to keep. `form` has theirs.
   */
  clashes?: string[];
};

/** A draft together with what the record says now, if that is something else than before. */
function catchUp(kind: RecordKind, draft: Draft, record: SavedRecord | null, saved: Form) {
  const { form, base, since, clashes = [] } = draft;
  if (!record || since === record.updatedAt) {
    // Also if they typed the same as is there by now.
    const differs = changedNames(kind, form, saved);
    return { form, clashes: clashes.filter((name) => differs.includes(name)) };
  }
  const merged = carryOver(kind, form, base, saved);
  const differs = changedNames(kind, merged, saved);
  const all = new Set([...clashes, ...clashesOf(kind, form, base, saved)]);
  return { form: merged, clashes: differs.filter((name) => all.has(name)) };
}

const NEEDED: Record<RecordKind, CopyKey> = {
  conditions: "form.onlyName",
  medications: "form.onlyName",
  allergies: "form.onlyNameAndType",
  vaccines: "form.onlyName",
  visits: "form.onlyType",
  results: "form.oneTest",
};

/** For the form inside another page, which stays: see `RecordInside`. */
type Inside = {
  /** Another draft than the one of the page for a new record. */
  slot?: string;
  /** The ID of a saved record, to change that one. */
  changes?: string;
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
  /** To the form of this saved record in the same place, with the draft that it has. */
  onOpen: (id: string) => void;
};

/** The form for a record inside another page. Its title gets the focus. */
export function RecordInside({ kind, ...inside }: { kind: RecordKind } & Inside) {
  return (
    <section>
      <FocusedTitle level={2}>{t("en", label(kind, inside.changes ? "edit" : "add"))}</FocusedTitle>
      {inside.changes ? (
        <Editing kind={kind} id={inside.changes} inside={inside} />
      ) : (
        <RecordForm kind={kind} id={inside.slot ?? "new"} record={null} inside={inside} />
      )}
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
  return (
    <Frame kind={kind} title="edit">
      <Editing kind={kind} id={id} />
    </Frame>
  );
}

/** Loads the record, and has a form for it as long as there is anything to change. */
function Editing({ kind, id, inside }: { kind: RecordKind; id: string; inside?: Inside }) {
  const { loaded, retry } = useRecord(kind, id);
  const [draft] = useDraft<Draft | null>(draftKey(kind, id), null);
  const isGone = loaded.is === "gone";
  if (loaded.is === "here" || (isGone && draft)) {
    return (
      <RecordForm
        kind={kind}
        id={id}
        record={isGone ? null : loaded.record}
        {...(inside && { inside })}
      />
    );
  }
  return (
    <>
      {loaded.is === "failed" ? (
        <LoadFailed className="mt-6" message={t("en", "records.oneLoadFailed")} onRetry={retry} />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t(
            "en",
            loaded.is !== "gone"
              ? "state.loading"
              : loaded.known
                ? "record.gone"
                : "record.notFound",
          )}
        </Text>
      )}
      {inside ? (
        <button
          type="button"
          onClick={() => inside.onBack(true)}
          className={`mt-4 ${SECOND_BUTTON} bg-white`}
        >
          {t("en", "action.back")}
        </button>
      ) : null}
    </>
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
      <KindHead kind={kind}>
        <Heading level={1}>{t("en", label(kind, title))}</Heading>
      </KindHead>
      {children}
      <Link href={listPage(kind)} className="mt-4 inline-flex min-h-11 items-center underline">
        {allOf(kind)}
      </Link>
    </main>
  );
}

/** What stands above the buttons after it could not simply be saved. */
type Outcome = string | null;

/** What the API has now, and which answers it ended. */
type Saved = { id: string } & EndsAnswers;

/**
 * One form for a new record and for a saved one. `record` is null for a new one, and for one
 * that was removed while they typed: that can only be added again, as a new one.
 *
 * A change is only saved if the record still says what it did when they began. If not, they see
 * what is new together with their own changes, and choose where both changed the same field.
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
  const isNew = inside ? !inside.changes : id === "new";
  const key = draftKey(kind, id);
  const router = useRouter();
  const [draft, setDraft, forget, draftNow] = useDraft<Draft | null>(key, null);
  const { busy, begin, end, draftId, tried, endDraft, isHere, tell } = useSaving(key);
  const [record, setRecord] = useState(loaded);
  const isGone = !isNew && record === null;
  const { hasHalves } = useDates();
  const empty = useMemo(() => onClock(formOf(kind, record), hasHalves), [kind, record, hasHalves]);
  const start = inside?.start;
  const saved = start
    ? { ...empty, texts: { ...empty.texts, name: start.name }, sensitive: start.sensitive }
    : empty;
  const isOlder = draft !== null && record !== null && draft.since !== record.updatedAt;
  const { form: written, clashes } = draft
    ? catchUp(kind, draft, record, saved)
    : { form: saved, clashes: [] };
  // They may have begun it with another country's clock.
  const form = onClock(written, hasHalves);
  // Then it was their own change, of which the answer was lost.
  const isSavedAlready = isOlder && saysTheSame(kind, form, saved);
  useEffect(() => {
    if (isSavedAlready) forget();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `forget` is new each time
  }, [isSavedAlready]);

  // Inside another page there can be a second form with the same fields.
  const own = useId();
  const ownId = (field: string) => (inside ? `${own}-${field}` : field);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(
    isGone
      ? t("en", "form.gone")
      : isOlder && !isSavedAlready
        ? t("en", "form.changedElsewhere")
        : null,
  );
  /** Something was sent, which may be there although no answer came. */
  const hasSent = useRef(false);
  /** The ID of the record that this draft was saved as before, with something else in it. */
  const [first, setFirst] = useState<string | null>(null);
  // They want to change that one, and its own form has changes that aren't saved.
  const [asksEarlier, setAsksEarlier] = useState(false);
  const [draftOfFirst, setDraftOfFirst, , draftOfFirstNow] = useDraft<Draft | null>(
    draftKey(kind, first ?? "none"),
    null,
  );
  const { area, refocus } = useRefocus<HTMLDivElement>();

  /** Whether the first one is what they mean. With null there is nothing to ask. */
  function askAbout(savedId: string | null) {
    setFirst(savedId);
    setAsksEarlier(false);
  }

  function set(some: Partial<Form>, open = clashes) {
    const next = { ...form, ...some };
    setProblem(null);
    askAbout(null);
    // What it says about a removed record goes on being so.
    if (!isGone) setOutcome(null);
    // Nothing of theirs is in it any more: what they write next is something else.
    if (!isGone && JSON.stringify({ ...next, chosen: false }) === JSON.stringify(saved)) endDraft();
    // Not if they have only used the switch: then the word list leaves it alone from now on.
    if (!isGone && JSON.stringify(next) === JSON.stringify(saved)) setDraft(null);
    else {
      const since = record?.updatedAt ?? null;
      setDraft({ form: next, base: saved, since, ...(open.length > 0 && { clashes: open }) });
    }
  }

  /** Of a field that was changed in both places, theirs or the one that is saved. */
  function choose(name: string, which: "mine" | "saved") {
    const left = clashes.filter((other) => other !== name);
    flushSync(() => set(which === "mine" ? {} : withFieldOf(form, saved, name), left));
    // The buttons are gone.
    goToProblem({ id: ownId(idOf(kind, name)), message: "" });
  }

  const setText = (name: string, value: string) => set({ texts: { ...form.texts, [name]: value } });

  /** Sends it. Gives the ID of the saved record and what it ended, or why it was not saved. */
  async function save(): Promise<Saved | "changed" | { first: string }> {
    if (!record) {
      const all = toSend(kind, form, null);
      try {
        return await calls.add({ ...all, draftId: draftId(form, { untilSaved: true }) });
      } catch (err) {
        const before = await savedAlready(err);
        if (before) return { first: before };
        throw err;
      }
    }
    const { updatedAt } = record;
    try {
      return await calls.update(id, { ...toSend(kind, form, record), ifUpdatedAt: updatedAt });
    } catch (err) {
      const now = (await changedSince(err)) as SavedRecord | null;
      if (!now) throw err;
      const mine: Draft = { form, base: saved, since: updatedAt };
      const nowSaved = formOf(kind, now);
      if (saysTheSame(kind, catchUp(kind, mine, now, nowSaved).form, nowSaved)) return { id };
      // Also if they left the page: then the next look at it says so.
      if (draftNow() === draft) setDraft(mine);
      setRecord(now);
      return "changed";
    }
  }

  function findWrong(): FieldProblem | null {
    const [open] = clashes;
    if (open) return { id: idOf(kind, open), message: t("en", "form.clash.choose") };
    return problemOf(kind, form, saved);
  }

  async function onSave() {
    const found = findWrong();
    flushSync(() => {
      setProblem(found);
      if (!isGone) setOutcome(null);
    });
    if (found) return goToProblem({ ...found, id: ownId(found.id) });
    const opener = document.activeElement;
    if (!begin()) return;
    hasSent.current = true;
    const wasOnline = navigator.onLine;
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
      const result = await save();
      if (result === "changed") {
        return failed(t("en", "form.changedElsewhere"), t("en", "left.record.changed"));
      }
      if ("first" in result) {
        askAbout(result.first);
        return failed(isGone ? outcome : null, t("en", "left.record.savedAlready"));
      }
      // "Change that one" of a new record can have put another text in its place meanwhile.
      if (draftNow() === draft) forget();
      end(true);
      // The page around it says so itself, and also what the record ended.
      if (inside && isHere()) return inside.onSaved();
      const { endedAnswers = [] } = result;
      tell({ text: t("en", endedAnswers.length > 0 ? "left.record.ended" : "left.record.saved") });
      if (isHere()) router.replace(recordPage(kind, result.id));
    } catch (err) {
      if (record && isNotFound(err)) {
        if (draftNow() === draft) setDraft({ form, base: saved, since: record.updatedAt });
        setRecord(null);
        return failed(t("en", "form.gone"), t("en", "left.record.changed"));
      }
      const why = (no: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", no), unsure: t("en", unsure) });
      failed(why("form.failed", "form.unsure"), why("left.record.failed", "left.record.unsure"));
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void onSave();
  }

  /** It is another record than the first one, so it gets an ID of its own. */
  function onAnother() {
    endDraft();
    flushSync(() => askAbout(null));
    void onSave();
  }

  /** They typed in the form of the first one while it was looked up. Both texts stay. */
  function onEarlierFound() {
    if (!isHere()) {
      const href = inside?.page ?? (isNew ? newPage(kind) : editPage(kind, id));
      const page = { href, name: t("en", "left.record.page") };
      tell({ failed: true, text: t("en", "left.record.savedAlready"), page });
    }
    end(false);
    askEarlier(true);
  }

  /** It is a correction of the first one: on to its form, with what they typed. */
  async function onChangeFirst(savedId: string) {
    const opener = document.activeElement;
    // Only what they have seen and agreed to replace, if there is anything.
    const agreed = draftOfFirst;
    if (!begin()) return;
    try {
      const now = await calls.get(savedId);
      const there = draftOfFirstNow();
      if (there && there !== agreed) return onEarlierFound();
      // The switch as they see it, also if the word list turned it on.
      const { on } = switchOf(form, saved);
      const typed = { ...form, sensitive: on, chosen: form.chosen || on };
      const nowSaved = formOf(kind, now);
      // One of those that were sent is the one that was saved. If the record says none of
      // them, it was changed since, and its form shows what clashes with the first one.
      const sent = tried() as Form[];
      const isAsSent = sent.some((one) => saysTheSame(kind, one, nowSaved));
      setDraftOfFirst(
        isAsSent
          ? { form: typed, base: nowSaved, since: now.updatedAt }
          : { form: typed, base: sent[0] ?? saved, since: null },
      );
      forget();
      end(true);
      if (!isHere()) return;
      if (inside) inside.onOpen(savedId);
      else router.replace(editPage(kind, savedId));
    } catch (err) {
      const isRemoved = isNotFound(err);
      if (isRemoved) {
        endDraft();
        askAbout(null);
      }
      setOutcome(
        isRemoved
          ? t("en", "form.savedAlready.gone")
          : whyNotSaved(err, t("en", "form.savedAlready.failed")),
      );
      end(false);
      refocus(opener);
    }
  }

  /** From one question about the first one to the other, or back. */
  function askEarlier(now: boolean) {
    setAsksEarlier(now);
    refocus();
  }

  /** The way out: nothing of it is kept, and nothing asks when the tab is closed. */
  function onDiscard() {
    forget();
    endDraft();
    if (inside) return inside.onBack(hasSent.current);
    router.replace(record ? recordPage(kind, id) : listPage(kind));
  }

  const { on, suggested } = switchOf(form, saved);
  return (
    <div ref={area}>
      <Text emphasis="secondary" className="mt-4">
        {/* eslint-disable-next-line security/detect-object-injection -- one of five names */}
        {t("en", NEEDED[kind])}
      </Text>
      {/* noValidate: the browser would say what is missing in its own words. */}
      <form noValidate onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        {/* Not while it saves: what is saved is always what is on the page. */}
        <fieldset disabled={busy} className="min-w-0">
          <Card className="flex flex-col gap-5">
            {fields.map((field) => (
              <div key={field.name}>
                <OneField
                  id={ownId(field.name)}
                  field={field}
                  form={form}
                  savedValue={isNew ? "" : String(record ? Reflect.get(record, field.name) : "")}
                  problem={problem && { ...problem, id: ownId(problem.id) }}
                  onText={(value) => setText(field.name, value)}
                  onDate={(value) => set({ dates: { ...form.dates, [field.name]: value } })}
                />
                <FromCareTeam
                  id={ownId(field.name)}
                  field={field}
                  texts={form.texts}
                  onPick={(texts) => set({ texts })}
                />
                {record && clashes.includes(field.name) ? (
                  <Clash
                    id={ownId(`${field.name}-there`)}
                    field={field}
                    record={record}
                    onChoose={(which) => choose(field.name, which)}
                  />
                ) : null}
              </div>
            ))}
            <SensitiveSwitch
              on={on}
              suggested={suggested}
              onChange={(sensitive) => set({ sensitive, chosen: true })}
            />
          </Card>
        </fieldset>

        {outcome || clashes.length > 0 ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {clashes.length > 0 ? t("en", "form.clash") : outcome}
          </Text>
        ) : null}
        {first && asksEarlier ? (
          <EarlierChanges
            busy={busy}
            // What they typed here stays, so they can come back to it.
            onGo={() => (inside ? inside.onOpen(first) : router.push(editPage(kind, first)))}
            onUseThese={() => void onChangeFirst(first)}
            onBack={() => askEarlier(false)}
          />
        ) : first ? (
          <SavedAlready
            busy={busy}
            onChange={() => (draftOfFirst ? askEarlier(true) : void onChangeFirst(first))}
            onAnother={onAnother}
          />
        ) : (
          <button type="submit" data-focus disabled={busy} className={MAIN_BUTTON}>
            {t("en", busy ? "form.saving" : isGone ? "form.addAsNew" : "action.save")}
          </button>
        )}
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
            onClick={() => inside.onBack(hasSent.current)}
            className={`${SECOND_BUTTON} bg-white`}
          >
            {t("en", "action.back")}
          </button>
        ) : null}
      </form>
    </div>
  );
}

/** The ID of the first box of a field. */
const idOf = (kind: RecordKind, name: string): string =>
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  RECORD_FIELDS[kind].some((field) => field.name === name && /date|time/.test(field.type))
    ? `${name}-year`
    : name;

/** Below a field that was changed here and also somewhere else: what is saved, and the choice. */
function Clash({
  field,
  id,
  record,
  onChoose,
}: {
  id: string;
  field: FieldSpec;
  record: SavedRecord;
  onChoose: (which: "mine" | "saved") => void;
}) {
  const { locale } = useDates();
  const value = inWords(field, record, locale);
  return (
    <div role="group" aria-labelledby={id} className="mt-2 border-l-4 border-ink-900 pl-3">
      <Text id={id} className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
        {value === null ? t("en", "form.clash.nothing") : t("en", "form.clash.there", { value })}
      </Text>
      <div className="mt-2 flex flex-wrap gap-3">
        {(["mine", "saved"] as const).map((which) => (
          <button
            key={which}
            type="button"
            onClick={() => onChoose(which)}
            className={`${SECOND_BUTTON} bg-white`}
          >
            {t("en", which === "mine" ? "form.clash.mine" : "form.clash.theirs")}
          </button>
        ))}
      </div>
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
