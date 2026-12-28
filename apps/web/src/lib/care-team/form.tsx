"use client";

import { type CopyKey, t } from "@familia/copy";
import { changedSince, isCareTeamFull, isNotFound, savedAlready } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import {
  allFields,
  carryOver,
  changedFields,
  changedNames,
  clashesOf,
  FIELDS,
  type Form,
  formOf,
  problemOf,
} from "@/lib/care-team/form-state";
import { draftKey, editPage, LIST, memberPage, NEW } from "@/lib/care-team/pages";
import { useMember } from "@/lib/care-team/use-member";
import { useDraft } from "@/lib/drafts";
import { Field, type FieldProblem, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { SavedAlready } from "@/lib/records/saved-already";
import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { CareTeamMember } from "@familia/domain";

type Draft = {
  form: Form;
  /** The form as it was before they typed, so that it is known what they changed. */
  base: Form;
  /** `updatedAt` of what it began with. */
  since: string | null;
};

export function NewMember() {
  return (
    <Frame title="careTeam.add">
      <MemberForm id="new" member={null} />
    </Frame>
  );
}

export function EditMember({ id }: { id: string }) {
  const { loaded, retry } = useMember(id);
  const [draft] = useDraft<Draft | null>(draftKey(id), null);
  return (
    <Frame title="careTeam.edit">
      {loaded.is === "here" ? (
        <MemberForm id={id} member={loaded.member} />
      ) : loaded.is === "gone" && draft ? (
        <MemberForm id={id} member={null} />
      ) : loaded.is === "failed" ? (
        <LoadFailed className="mt-6" message={t("en", "careTeam.loadFailed")} onRetry={retry} />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t("en", loaded.is === "gone" ? "careTeam.notFound" : "state.loading")}
        </Text>
      )}
    </Frame>
  );
}

function Frame({ title, children }: { title: CopyKey; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <KindHead kind="careTeam">
        <Heading level={1}>{t("en", title)}</Heading>
      </KindHead>
      {children}
      <Link href={LIST} className="mt-4 inline-flex min-h-11 items-center underline">
        {t("en", "careTeam.all")}
      </Link>
    </main>
  );
}

/**
 * One form for a new one and for a saved one. `member` is null for a new one, and for one that
 * was removed while they typed, which can only be added again.
 *
 * A change is only saved if nothing was changed since they began. If something was, the form
 * shows it together with their own changes, and what is saved below each field that both
 * changed. They look at it and save again.
 */
function MemberForm({ id, member: loaded }: { id: string; member: CareTeamMember | null }) {
  const isNew = id === "new";
  const key = draftKey(id);
  const router = useRouter();
  const [draft, setDraft, forget, draftNow] = useDraft<Draft | null>(key, null);
  const { busy, begin, end, draftId, endDraft, isHere, tell } = useSaving(key);
  const [member, setMember] = useState(loaded);
  const isGone = !isNew && member === null;
  const saved = formOf(member);
  const isOlder = draft !== null && member !== null && draft.since !== member.updatedAt;
  const form = !draft ? saved : isOlder ? carryOver(draft.form, draft.base, saved) : draft.form;
  // Then it was their own change, of which the answer was lost.
  const isSavedAlready = isOlder && changedNames(form, saved).length === 0;
  useEffect(() => {
    if (isSavedAlready) forget();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `forget` is new each time
  }, [isSavedAlready]);

  /** What is saved in the fields that both changed, until they save or change them again. */
  const [clashes, setClashes] = useState<(keyof Form)[]>(() =>
    draft && isOlder ? clashesOf(draft.form, draft.base, saved) : [],
  );
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [outcome, setOutcome] = useState<string | null>(
    isGone
      ? t("en", "form.gone")
      : isOlder && !isSavedAlready
        ? t("en", "form.changedElsewhere")
        : null,
  );
  /** The ID that this draft was saved under before, with something else in it. */
  const [first, setFirst] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  function set(some: Partial<Form>) {
    const next = { ...form, ...some };
    setProblem(null);
    setFirst(null);
    setClashes(clashes.filter((name) => !(name in some)));
    // What it says about a removed one goes on being so.
    if (!isGone) setOutcome(null);
    if (!isGone && JSON.stringify(next) === JSON.stringify(saved)) {
      endDraft();
      return setDraft(null);
    }
    setDraft({ form: next, base: saved, since: member?.updatedAt ?? null });
  }

  /** Sends it, and gives the ID, or why it was not saved. */
  async function save(): Promise<{ id: string } | { first: string } | "changed"> {
    if (!member) {
      try {
        const sent = { ...allFields(form), draftId: draftId(form, { untilSaved: true }) };
        return await api.addCareTeamMember(sent);
      } catch (err) {
        const before = await savedAlready(err);
        if (before) return { first: before };
        throw err;
      }
    }
    const { updatedAt } = member;
    try {
      const change = { ...changedFields(form, saved), ifUpdatedAt: updatedAt };
      return await api.updateCareTeamMember(id, change);
    } catch (err) {
      const now = (await changedSince(err)) as CareTeamMember | null;
      if (!now) throw err;
      const there = formOf(now);
      if (changedNames(carryOver(form, saved, there), there).length === 0) return { id };
      // Also if they left the page: then the next look at it says so.
      if (draftNow() === draft) setDraft({ form, base: saved, since: updatedAt });
      setClashes(clashesOf(form, saved, there));
      setMember(now);
      return "changed";
    }
  }

  function onSaved(savedId: string) {
    if (draftNow() === draft) forget();
    end(true);
    tell({ text: t("en", "left.record.saved") });
    if (isHere()) router.replace(memberPage(savedId));
  }

  function onNotSaved(here: string | null, left: string, opener: Element | null) {
    if (isHere()) setOutcome(here);
    else {
      const page = { href: isNew ? NEW : editPage(id), name: t("en", "left.record.page") };
      tell({ failed: true, text: left, page });
    }
    end(false);
    refocus(opener);
  }

  async function onFailed(err: unknown, wasOnline: boolean, opener: Element | null) {
    if (member && isNotFound(err)) {
      if (draftNow() === draft) setDraft({ form, base: saved, since: member.updatedAt });
      setMember(null);
      return onNotSaved(t("en", "form.gone"), t("en", "left.record.changed"), opener);
    }
    const isFull = await isCareTeamFull(err);
    const why = (failed: CopyKey, unsure: CopyKey) =>
      whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
    const here = isFull ? t("en", "careTeam.tooMany") : why("form.failed", "form.unsure");
    onNotSaved(here, why("left.record.failed", "left.record.unsure"), opener);
  }

  async function onSave() {
    const found = problemOf(form);
    flushSync(() => {
      setProblem(found);
      if (!isGone) setOutcome(null);
    });
    if (found) return goToProblem(found);
    const opener = document.activeElement;
    if (!begin()) return;
    const wasOnline = navigator.onLine;
    try {
      const result = await save();
      if (result === "changed") {
        const [here, left] = [t("en", "form.changedElsewhere"), t("en", "left.record.changed")];
        return onNotSaved(here, left, opener);
      }
      if ("first" in result) {
        setFirst(result.first);
        return onNotSaved(null, t("en", "left.record.savedAlready"), opener);
      }
      onSaved(result.id);
    } catch (err) {
      await onFailed(err, wasOnline, opener);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Enter in a field doesn't choose for them.
    if (!first) void onSave();
  }

  /** It is a correction of the one that was saved before. */
  async function onChangeFirst(savedId: string) {
    const opener = document.activeElement;
    if (!begin()) return;
    const wasOnline = navigator.onLine;
    try {
      await api.updateCareTeamMember(savedId, allFields(form));
      onSaved(savedId);
    } catch (err) {
      if (!isNotFound(err)) return onFailed(err, wasOnline, opener);
      endDraft();
      setFirst(null);
      onNotSaved(t("en", "form.savedAlready.gone"), t("en", "left.record.failed"), opener);
    }
  }

  /** It is another one, so it gets an ID of its own. */
  function onAnother() {
    endDraft();
    flushSync(() => setFirst(null));
    void onSave();
  }

  function onDiscard() {
    forget();
    endDraft();
    router.replace(member ? memberPage(id) : LIST);
  }

  return (
    <div ref={area}>
      <Text emphasis="secondary" className="mt-4">
        {t("en", "form.onlyName")}
      </Text>
      {/* noValidate: the browser would say what is missing in its own words. */}
      <form noValidate onSubmit={onSubmit} className="mt-6 flex flex-col gap-4">
        {/* Not while it saves: what is saved is always what is on the page. */}
        <fieldset disabled={busy} className="min-w-0">
          <Card className="flex flex-col gap-5">
            {FIELDS.map(({ name, label, hint, needed, rows, inputMode }) => (
              <div key={name}>
                <Field
                  id={name}
                  label={t("en", label)}
                  hint={hint && t("en", hint)}
                  required={Boolean(needed)}
                  autoComplete="off"
                  // eslint-disable-next-line security/detect-object-injection -- a name from FIELDS
                  value={form[name]}
                  onChange={(value) => set({ [name]: value })}
                  problem={problem}
                  {...(rows && { rows })}
                  {...(inputMode && { inputMode, autoCapitalize: "none", spellCheck: false })}
                />
                {clashes.includes(name) ? (
                  <Text className="mt-2 whitespace-pre-wrap border-l-4 border-ink-900 pl-3 text-sm [overflow-wrap:anywhere]">
                    {/* eslint-disable-next-line security/detect-object-injection -- likewise */}
                    {saved[name]
                      ? // eslint-disable-next-line security/detect-object-injection -- likewise
                        t("en", "form.clash.there", { value: saved[name] })
                      : t("en", "form.clash.nothing")}
                  </Text>
                ) : null}
              </div>
            ))}
            <div>
              <label className="flex min-h-11 items-center gap-3 font-medium">
                <input
                  type="checkbox"
                  aria-describedby="isPrimary-hint"
                  checked={form.isPrimary}
                  onChange={(e) => set({ isPrimary: e.target.checked })}
                  className="h-5 w-5 shrink-0 accent-ink-900"
                />
                {t("en", "careTeam.isPrimary")}
              </label>
              <Text id="isPrimary-hint" emphasis="secondary" className="text-sm">
                {t("en", "careTeam.isPrimary.hint")}
              </Text>
            </div>
          </Card>
        </fieldset>
        {outcome ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {outcome}
          </Text>
        ) : null}
        {first ? (
          <SavedAlready
            busy={busy}
            onChange={() => void onChangeFirst(first)}
            onAnother={onAnother}
          />
        ) : (
          <button type="submit" data-focus disabled={busy} className={MAIN_BUTTON}>
            {t("en", busy ? "form.saving" : isGone ? "form.addAsNew" : "action.save")}
          </button>
        )}
        {draft ? (
          <button type="button" disabled={busy} onClick={onDiscard} className={SECOND_BUTTON}>
            {t("en", isGone ? "form.letGo" : "form.discard")}
          </button>
        ) : null}
      </form>
    </div>
  );
}
