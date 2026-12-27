"use client";

import { type CopyKey, t } from "@familia/copy";
import { healthProfileProblem } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useState } from "react";
import { flushSync } from "react-dom";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useDraft } from "@/lib/drafts";
import { type FieldProblem, goToProblem } from "@/lib/field";
import { type Draft, formOf, onlyChanged, problemOf, toSend } from "@/lib/health/form";
import { relativeKey, RelativeForm } from "@/lib/health/relatives";
import { type AnsweringKind, useHealth } from "@/lib/health/use-health";
import { screenOf, STATEMENT_TEXTS } from "@/lib/health-screens";
import { draftKey } from "@/lib/records/kinds";
import { AddRecord } from "@/lib/records/record-form";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { useSession } from "@/lib/session";
import { Settled } from "@/lib/settled";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { Opened } from "@/lib/health/questions";
import type { NoneStatement } from "@familia/domain";
import type { HealthProfileChanges, Me } from "@familia/sdk";
import type { Route } from "next";

/** Only a ready account has them, and RequireSession lets no other in here. */
const unitsOf = (user: Me) => (user.accountState === "ready" ? user.preferredUnits : "metric");

export type Actions = {
  busy: boolean;
  /** Something is typed or chosen here and not saved. */
  isUnsaved: boolean;
  /** Saves what they changed, and `more` with it. Then `done`, if they are still here. */
  save: (done: () => void, more?: HealthProfileChanges) => void;
  /** Saves only `what`. If that fails, it says so, or goes on all the same. */
  only: (what: HealthProfileChanges, done: () => void, evenIfFailed?: boolean) => void;
  forget: () => void;
};

/** Which records a screen adds, by its statement. */
const KIND_OF: Partial<Record<NoneStatement, AnsweringKind>> = {
  noAllergies: "allergies",
  noMedications: "medications",
  noConditions: "conditions",
};

/**
 * The questions of one screen, after signing up and in Me. `onSubmit` is for its main button,
 * and `children` has the buttons. In place of all that, it shows the form for a record or a
 * relative while someone fills it in.
 */
export function ScreenForm({
  number,
  page,
  onSubmit,
  children,
}: {
  number: number;
  /** Where it is, for a message after the page was left. */
  page: Route;
  onSubmit: (actions: Actions) => void;
  children: (actions: Actions) => ReactNode;
}) {
  const { user } = useSession();
  const { profile, change, reload } = useHealth();
  const { Questions, statement } = screenOf(number);
  const saved = formOf(profile.answers, unitsOf(user));
  const key = `health:${number}`;
  const [draft, setDraft, forget] = useDraft<Draft>(key, {});
  const { busy, begin, end, isHere, tell } = useSaving(key);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const kind = statement && KIND_OF[statement];
  const [halfDone] = useDraft<unknown>(
    kind ? draftKey(kind, "new") : statement ? relativeKey(null) : "",
    null,
  );
  // Someone who left while they filled in such a form finds it open.
  const [opened, setOpened] = useState<Opened | "closing" | null>(
    !halfDone ? null : kind ? { form: "record", kind } : { form: "relative", id: null },
  );

  function set(some: Draft) {
    setDraft(onlyChanged({ ...draft, ...some }, saved));
    setProblem(null);
    setError(null);
    setSaid(null);
  }

  async function send(what: HealthProfileChanges, done: () => void, evenIfFailed: boolean) {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    const wasOnline = navigator.onLine;
    try {
      await change(what);
    } catch (err) {
      const isAgainstRecords = (await healthProfileProblem(err)) === "has_records";
      if (isAgainstRecords) {
        await reload();
        // eslint-disable-next-line @typescript-eslint/no-unused-vars -- all but the statement
        const { [statement as NoneStatement]: _gone, ...rest } = draft;
        setDraft(rest);
      }
      end(false);
      if (evenIfFailed && isHere()) return done();
      const why = (failed: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
      if (isHere()) {
        setError(
          isAgainstRecords ? t("en", "health.hasRecords") : why("form.failed", "form.unsure"),
        );
      } else {
        tell({
          failed: true,
          text: why("left.health.failed", "left.health.unsure"),
          page: { href: page, name: t("en", "left.health.page") },
        });
      }
      return refocus(opener);
    }
    if (what.answers || what.clear) forget();
    end(true);
    if (isHere()) done();
    else tell({ text: t("en", "left.health.saved") });
  }

  function save(done: () => void, more: HealthProfileChanges = {}) {
    const found = problemOf(draft);
    flushSync(() => setProblem(found));
    if (found) return goToProblem(found);
    const what = { ...toSend(draft, saved, profile.answers), ...more };
    if (Object.keys(what).length === 0) {
      forget();
      return done();
    }
    void send(what, done, false);
  }

  const actions: Actions = {
    busy,
    isUnsaved: Object.keys(draft).length > 0,
    save,
    only: (what, done, evenIfFailed = false) => void send(what, done, evenIfFailed),
    forget,
  };

  /** Back to the questions, after an entry was saved or not. */
  function close(text: string | null) {
    setOpened(null);
    setSaid(text);
    refocus();
  }
  const addedText = (ended: NoneStatement[], text: CopyKey) => {
    const [first] = ended;
    if (!first) return t("en", text);
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    const answer = t("en", STATEMENT_TEXTS[first]);
    return `${t("en", text)} ${t("en", "health.endedNow", { answer })}`;
  };
  async function onRecordSaved() {
    // Not the empty form, which could be saved again.
    flushSync(() => setOpened("closing"));
    close(addedText(await reload(), "health.records.added"));
  }
  /** What they tried to save may be there although no answer came, and may have ended an answer. */
  async function onBack(tried: boolean) {
    if (!tried) return close(null);
    flushSync(() => setOpened("closing"));
    const ended = await reload();
    close(ended.length > 0 ? addedText(ended, "health.records.added") : null);
  }

  function onFormSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmit(actions);
  }

  if (opened === "closing") {
    return (
      <Text emphasis="secondary" className="mt-6">
        {t("en", "state.loading")}
      </Text>
    );
  }
  if (opened) {
    return (
      <Settled key="opened" onlyFirst className="mt-6">
        {opened.form === "record" ? (
          <AddRecord
            kind={opened.kind}
            {...(opened.slot && { slot: opened.slot })}
            {...(opened.name && { start: { name: opened.name.trim(), sensitive: true } })}
            page={page}
            onSaved={() => void onRecordSaved()}
            onBack={(tried) => void onBack(tried)}
          />
        ) : (
          <RelativeForm
            id={opened.id}
            page={page}
            onSaved={(ended) => close(addedText(ended, "health.relatives.added"))}
            onBack={(tried) => void onBack(tried)}
          />
        )}
      </Settled>
    );
  }
  return (
    <Settled key="questions" onlyFirst className="mt-6">
      <div ref={area}>
        <Said className="mb-4">{said}</Said>
        {statement ? <EndedNotice statement={statement} /> : null}
        {/* noValidate: the browser would say what is missing in its own words. */}
        <form noValidate onSubmit={onFormSubmit} className="flex flex-col gap-4">
          {/* Not while it saves: what is saved is always what is on the page. */}
          <fieldset
            disabled={busy}
            data-focus={said ? undefined : true}
            tabIndex={-1}
            className="flex min-w-0 flex-col gap-8 outline-none"
          >
            <Questions
              form={{ ...saved, ...draft }}
              draft={draft}
              set={set}
              problem={problem}
              open={setOpened}
            />
          </fieldset>
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}
          {children(actions)}
        </form>
      </div>
    </Settled>
  );
}

/** Says that a record from elsewhere ended what they said, until they have seen it. */
function EndedNotice({ statement }: { statement: NoneStatement }) {
  const { profile, change } = useHealth();
  const [failed, setFailed] = useState(false);
  if (!profile.endedAnswers.includes(statement)) return null;

  async function onSeen() {
    setFailed(false);
    await change({ endedSeen: [statement] }).catch(() => setFailed(true));
  }

  return (
    <aside className="mb-6 rounded-md border border-zinc-300 bg-surface2 px-4 py-3 text-sm">
      {/* eslint-disable-next-line security/detect-object-injection -- one of four names */}
      <p>{t("en", "health.ended", { answer: t("en", STATEMENT_TEXTS[statement]) })}</p>
      {failed ? (
        <Text role="alert" emphasis="error" className="mt-1 text-sm">
          {t("en", "health.endedFailed")}
        </Text>
      ) : null}
      <button
        type="button"
        onClick={() => void onSeen()}
        className={`mt-2 bg-white ${SECOND_BUTTON}`}
      >
        {t("en", "health.endedOk")}
      </button>
    </aside>
  );
}
