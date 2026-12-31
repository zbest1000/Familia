import { t } from "@familia/copy";
import { isSensitive, type RecordKind } from "@familia/domain";
import {
  catchUp,
  changedNames,
  draftKey,
  type Form,
  formOf,
  onClock,
  problemOf,
  type RecordDraft,
  RECORD_FIELDS,
  type SavedRecord,
  saysTheSame,
  switchOf,
  toSend,
  withFieldOf,
} from "@familia/records";
import { changedSince, isNotFound } from "@familia/sdk";
import { useEffect, useMemo, useRef, useState } from "react";

import { useDrafts } from "../lib/drafts";
import { useForm } from "../lib/use-form";
import { whyFailed } from "../lib/why-failed";

import { callsFor } from "./calls";
import { timeOfField, type TimePart } from "./TimeField";
import { useDates } from "./use-dates";

/** What was saved, and whether it ended an answer, such as "I have no allergies". */
export type Saved = { id: string; hasEnded: boolean };

const TIME_PARTS: TimePart[] = ["hour", "minute", "clock"];

/** What happened to the record while they typed. */
type Notice = {
  text: string;
  /** Another one each time that it happens. */
  key: string;
  /** The fields that were changed in both places when it came, also once they have chosen. */
  names: string[];
  isOver: boolean;
};

/** The record says something else than when they began. `now` is what it says. */
class ChangedElsewhere extends Error {
  constructor(readonly now: SavedRecord) {
    super("changed elsewhere");
  }
}
/** The one that this form was saved as before can't be looked up. */
class FirstNotLoaded extends Error {
  constructor(readonly why: unknown) {
    super("not loaded");
  }
}

const isAbout = (problemName: string, field: string): boolean =>
  problemName === field || problemName.startsWith(`${field}-`);

/** Of what the form had loaded and what the API said when it refused, the one that is newer. */
const newest = (loaded: SavedRecord, other: SavedRecord | null): SavedRecord =>
  other && other.updatedAt > loaded.updatedAt ? other : loaded;

/**
 * The form of a new record (`id` is null) or of a saved one. `loaded` is null for a new one, and
 * for one that was removed meanwhile: that can only be added again, as a new one.
 *
 * As on the website, a change is only saved if the record still says what it did when they began.
 * If not, they see what is new together with their own changes, and choose where both changed the
 * same field.
 */
export function useRecordForm({
  kind,
  id,
  loaded,
  onSaved,
  onOpen,
}: {
  kind: RecordKind;
  id: string | null;
  loaded: SavedRecord | null;
  onSaved: (saved: Saved) => void;
  /** To the form of this saved record, which has what they typed here. */
  onOpen: (id: string) => void;
}) {
  const { hasHalves } = useDates();
  const drafts = useDrafts();
  const name = draftKey(kind, id ?? "new");
  const calls = callsFor(kind);

  const [newer, setNewer] = useState<SavedRecord | null>(null);
  const [isRemoved, setRemoved] = useState(false);
  const record = loaded && !isRemoved ? newest(loaded, newer) : null;
  const isGone = id !== null && record === null;
  const since = record?.updatedAt ?? null;
  const saved = useMemo(() => onClock(formOf(kind, record), hasHalves), [kind, record, hasHalves]);

  /** What they see of a draft: their changes, in what the record says now. */
  function look(draft: RecordDraft): { form: Form; clashes: string[] } {
    const { form, clashes } = catchUp(kind, draft, record, saved);
    return { form: onClock(form, hasHalves), clashes };
  }

  const done = useRef<Saved | { opens: string } | null>(null);

  const typing = useForm<RecordDraft>({
    name,
    start: { form: saved, base: saved, since },
    isEmpty: ({ form }) =>
      !isGone && JSON.stringify({ ...form, chosen: false }) === JSON.stringify(saved),

    check(draft) {
      const seen = look(draft);
      const [open] = seen.clashes;
      const found = open
        ? { id: open, message: t("en", "form.clash.choose") }
        : problemOf(kind, seen.form, saved);
      // Its fields have names of their own, below "form".
      return found && { field: found.id as "form", message: found.message };
    },

    async save(draft, { draftId }) {
      const { form } = look(draft);
      if (!record) {
        const added = await calls.add({ ...toSend(kind, form, null), draftId });
        done.current = { id: added.id, hasEnded: Boolean(added.endedAnswers?.length) };
        return;
      }
      try {
        const change = { ...toSend(kind, form, record), ifUpdatedAt: record.updatedAt };
        const changed = await calls.update(record.id, change);
        done.current = { id: record.id, hasEnded: Boolean(changed.endedAnswers?.length) };
      } catch (err) {
        const now = (await changedSince(err)) as SavedRecord | null;
        if (!now) throw err;
        const mine = { form, base: saved, since: record.updatedAt };
        const nowSaved = onClock(formOf(kind, now), hasHalves);
        // Their own change, of which the answer was lost.
        if (!saysTheSame(kind, catchUp(kind, mine, now, nowSaved).form, nowSaved)) {
          throw new ChangedElsewhere(now);
        }
        done.current = { id: record.id, hasEnded: false };
      }
    },

    /** It is a correction of the first one: on to its form, with what they typed. */
    async update(first, draft) {
      const { form } = look(draft);
      let now: SavedRecord;
      try {
        now = await calls.get(first);
      } catch (err) {
        if (isNotFound(err)) throw err;
        throw new FirstNotLoaded(err);
      }
      // The switch as they see it, also if the word list turned it on.
      const { on } = switchOf(form, saved);
      const typed = { ...form, sensitive: on, chosen: form.chosen || on };
      const nowSaved = onClock(formOf(kind, now), hasHalves);
      // One of those that were sent is the one that was saved. If the record says none of them,
      // it was changed since, and its form shows what clashes with the first one.
      const answers = drafts.latest(name).tried?.answers ?? [];
      const sent = answers.map((one) => (JSON.parse(one) as RecordDraft).form);
      const isAsSent = sent.some((one) => saysTheSame(kind, one, nowSaved));
      const values: RecordDraft = isAsSent
        ? { form: typed, base: nowSaved, since: now.updatedAt }
        : { form: typed, base: sent[0] ?? saved, since: null };
      drafts.change(draftKey(kind, first), { values, problem: null });
      done.current = { opens: first };
    },

    onSaved() {
      const what = done.current;
      if (what && "opens" in what) onOpen(what.opens);
      else if (what) onSaved(what);
    },

    explain(err) {
      if (err instanceof FirstNotLoaded) {
        return whyFailed(err.why, t("en", "form.savedAlready.failed"));
      }
      const isNowGone = record !== null && isNotFound(err);
      if (!isNowGone && !(err instanceof ChangedElsewhere)) return null;
      // Kept as what they changed in the record that they saw, also for the next time that it
      // is opened.
      drafts.change(name, { values: { form, base: saved, since } });
      if (err instanceof ChangedElsewhere) setNewer(err.now);
      else setRemoved(true);
      return t("en", isNowGone ? "form.gone" : "form.changedElsewhere");
    },
  });

  const { form, clashes } = look(typing.values);
  const isTyped = drafts.all.get(name)?.values !== undefined;
  const isOlder = isTyped && record !== null && typing.values.since !== since;
  // Then it was their own change, of which the answer was lost.
  const isSavedAlready = isOlder && saysTheSame(kind, form, saved);
  const { discard } = typing;
  useEffect(() => {
    if (isSavedAlready) discard();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `discard` is new each time
  }, [isSavedAlready]);

  /** `some` gets what the fields have reported until now, also what isn't drawn yet. */
  function set(some: Partial<Form> | ((now: Form) => Partial<Form>), open = clashes) {
    const { form: now } = look(typing.now());
    const next = { ...now, ...(typeof some === "function" ? some(now) : some) };
    // Not if they have only used the switch: then the word list leaves it alone from now on.
    if (!isGone && JSON.stringify(next) === JSON.stringify(saved)) discard();
    else typing.set({ form: next, base: saved, since, clashes: open });
  }

  // The first one may have changes of its own that aren't saved. They ask before those go.
  const [asksEarlier, setAsksEarlier] = useState(false);
  const { savedAlready: first } = typing;
  const hasEarlier =
    first !== null && drafts.all.get(draftKey(kind, first.id))?.values !== undefined;
  const change = first?.change ?? null;

  /** What happened to the record while they typed, until they type on in what it says now. */
  const news =
    clashes.length > 0
      ? t("en", "form.clash")
      : isGone
        ? t("en", "form.gone")
        : isOlder && !isSavedAlready
          ? t("en", "form.changedElsewhere")
          : null;
  // It stands above what they type in. If it went as soon as they went on, all of that would move
  // away under their fingers, so it stays as it came until the form is saved or thrown away.
  const [notice, setNotice] = useState<Notice | null>(null);
  const key = `${since}: ${news}`;
  if (news !== null && notice?.key !== key) {
    setNotice({ text: news, key, names: clashes, isOver: false });
  }
  // The same, as it was heard when they saved.
  const isInNotice =
    news !== null &&
    (["form.clash", "form.gone", "form.changedElsewhere"] as const).some(
      (one) => typing.problem === t("en", one),
    );

  // It says that nothing is saved yet. That can't go on standing there once they hear that nobody
  // knows if it was saved, or once it is. That a record is gone stays true, and lets them let it go.
  const [heard, setHeard] = useState(typing.problem);
  const hearsMore = typing.problem !== heard && typing.problem !== null && !isInNotice;
  if (typing.problem !== heard) setHeard(typing.problem);
  if (notice && !notice.isOver && ((hearsMore && !isGone) || isSavedAlready)) {
    setNotice({ ...notice, isOver: true });
  }

  // Of a date, the name of the problem has the part of it too, as in "onset-year".
  const { wrong } = typing;
  // eslint-disable-next-line security/detect-object-injection -- one of six names
  const fields = RECORD_FIELDS[kind];
  const wrongField = wrong && fields.find(({ name: field }) => isAbout(wrong.name, field));
  const wrongPart =
    (wrongField?.type === "time" &&
      TIME_PARTS.find((part) => wrong?.name === `${wrongField.name}-${part}`)) ||
    null;

  return {
    fields,
    record,
    form,
    clashes,
    isGone,
    /** Whether there is something that they can throw away. */
    isTyped,
    set,
    /** Of a field that was changed in both places, theirs or the one that is saved. */
    choose: (field: string, which: "mine" | "saved") =>
      set(
        which === "mine" ? {} : withFieldOf(form, saved, field),
        clashes.filter((other) => other !== field),
      ),
    switched: switchOf(form, saved),
    /** Whether the saved record is sensitive, or was when they began if it is gone. */
    wasSensitive: record ? isSensitive(record) : typing.values.base.sensitive,
    /** The names of the fields that say something else than what is saved. */
    changed: changedNames(kind, form, saved),
    /** What is wrong with one field. */
    problemWith: (field: string): string | null =>
      wrong && isAbout(wrong.name, field) ? wrong.problem : null,
    /** Which part of its time that is about, if it is not about its date. */
    wrongPartOf: (field: string): TimePart | null =>
      wrongField?.name === field ? wrongPart : null,
    /** The field that can't be saved like this, with what it is called on the page. */
    wrong:
      wrong && wrongField
        ? {
            // The page goes to the line with the time, if that is what is wrong.
            name: wrongPart ? timeOfField(wrongField.name) : wrongField.name,
            label: t("en", wrongField.label),
            problem: wrong.problem,
          }
        : null,
    notice: notice?.isOver ? null : notice,
    /** What to say near the button, if it is not about a field. */
    problem: isInNotice ? null : typing.problem,
    /** Whether nobody knows if it was saved: then `problem` is no mistake, and not red. */
    isUnsure: typing.isUnsure,
    busy: typing.busy,
    submit: typing.submit,
    discard,
    first: first && {
      ...first,
      change: change && (async () => (hasEarlier ? (setAsksEarlier(true), false) : change())),
    },
    /** They want to change the first one, and its form has earlier changes. */
    earlier:
      first && change && asksEarlier && hasEarlier
        ? {
            go: () => onOpen(first.id),
            replace: () => void change(),
            back: () => setAsksEarlier(false),
          }
        : null,
  };
}

export type RecordFormState = ReturnType<typeof useRecordForm>;
