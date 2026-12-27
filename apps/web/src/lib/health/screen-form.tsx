"use client";

import { type CopyKey, t } from "@familia/copy";
import { FIRST_BIRTH_DATE } from "@familia/domain";
import { healthProfileProblem } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useAllDrafts, useDraft } from "@/lib/drafts";
import { type FieldProblem, goToProblem } from "@/lib/field";
import { Clash } from "@/lib/health/clash";
import {
  caughtUp,
  type Draft,
  formOf,
  onlyChanged,
  problemOf,
  refusedSmoking,
  toSend,
  withBase,
} from "@/lib/health/form";
import { goneWith, RelativeForm } from "@/lib/health/relatives";
import { answersKey, upToDate, useUnits, useUnsaved } from "@/lib/health/unsaved";
import { useHealth } from "@/lib/health/use-health";
import { screenOf, STATEMENT_TEXTS } from "@/lib/health-screens";
import { RecordInside } from "@/lib/records/record-form";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { useSession } from "@/lib/session";
import { Settled } from "@/lib/settled";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { Opened } from "@/lib/health/questions";
import type { AnswerKey, NoneStatement } from "@familia/domain";
import type { HealthProfileChanges, Me } from "@familia/sdk";
import type { Route } from "next";

/** Only a ready account has them, and RequireSession lets no other in here. */
const bornOn = (user: Me) => (user.accountState === "ready" ? user.dateOfBirth : FIRST_BIRTH_DATE);

export type Actions = {
  busy: boolean;
  /** Saves what they changed, and more with it. Then `done`, if they are still here. */
  save: (done: () => void, more?: SaveMore) => void;
  /** Saves only `what`. If that fails, it says so, or goes on all the same. */
  only: (what: HealthProfileChanges, done: () => void, evenIfFailed?: boolean) => void;
  forget: () => void;
  /** Opens a form in place of the questions. */
  open: (what: Opened) => void;
};

type SaveMore = {
  /** What to save beside the answers. */
  what?: HealthProfileChanges;
  /** Also the changed answers of the other screens. */
  all?: boolean;
  /** Goes to another screen, if something is wrong there. It says there what it is. */
  wrongOn?: WrongOn;
};
type WrongOn = (screen: number) => void;
/** Changed answers of one screen, and where they are kept. */
type Sent = { key: string; draft: Draft; screen: number };

/**
 * The questions of one screen, after signing up and in Me. `onSubmit` is for its main button,
 * and `children` has the buttons. In place of all that, it shows the form for a record or a
 * relative while someone fills it in.
 */
export function ScreenForm({
  number,
  page,
  onSubmit,
  step,
  children,
}: {
  number: number;
  /** Where it is, for a message after the page was left. */
  page: Route;
  onSubmit: (actions: Actions) => void;
  /** Which buttons there are. When others take their place, a second tap doesn't press them. */
  step?: string;
  children: (actions: Actions) => ReactNode;
}) {
  const { user } = useSession();
  const health = useHealth();
  const { profile, change, reload } = health;
  const { Questions, statement } = screenOf(number);
  const units = useUnits();
  const saved = formOf(profile.answers, units);
  const key = answersKey(number);
  const [stored, setDraft, forget] = useDraft<Draft>(key, {});
  const draft = upToDate(stored, health, units);
  const isSettled = JSON.stringify(draft) !== JSON.stringify(stored);
  useEffect(() => {
    if (isSettled) setDraft(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- both are new each time
  }, [isSettled]);
  const { drop, put } = useAllDrafts();
  const unsaved = useUnsaved();
  const { busy, begin, end, isHere, tell } = useSaving(key);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  // Someone who left while they filled in such a form finds it open.
  const [opened, setOpened] = useState<Opened | "closing" | null>(
    unsaved.find(({ screen, entry }) => screen === number && entry)?.entry ?? null,
  );

  // They came here because of it, from another screen.
  const { wrong } = stored;
  useEffect(() => {
    if (!wrong) return;
    setDraft(onlyChanged(draft, saved));
    setProblem(wrong);
    if (draft.clashes) setError(t("en", "health.changedSince"));
    goToProblem(wrong);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the others are new each time
  }, [wrong]);

  function set(some: Draft) {
    setDraft(onlyChanged(withBase({ ...draft, ...some }, profile.answers), saved));
    setProblem(null);
    setError(null);
    setSaid(null);
  }

  /** After they looked at what another tab or device had saved. */
  function onChosen(key: AnswerKey, which: "mine" | "saved") {
    const { clashes = [], ...rest } = draft;
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    if (which === "saved") delete rest[key];
    setDraft(onlyChanged({ ...rest, clashes: clashes.filter((one) => one !== key) }, saved));
    setProblem(null);
    setError(null);
    setTurn((n) => n + 1);
  }

  /** Goes to the screen of one of the drafts, and says there what is wrong. */
  function leadTo({ key: one, draft: was, screen }: Sent, found: FieldProblem, wrongOn?: WrongOn) {
    put(one, { ...was, wrong: found });
    wrongOn?.(screen);
  }

  /** `sent`: the drafts that `what` was made of. */
  async function send(
    what: HealthProfileChanges,
    done: () => void,
    {
      evenIfFailed = false,
      sent = [],
      wrongOn,
    }: { evenIfFailed?: boolean; sent?: Sent[]; wrongOn?: WrongOn | undefined },
  ) {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    const wasOnline = navigator.onLine;
    try {
      await change(what);
    } catch (err) {
      const code = await healthProfileProblem(err);
      const refused =
        code === "has_records"
          ? t("en", "health.hasRecords")
          : code === "changed_since"
            ? t("en", "health.changedSince")
            : null;
      if (refused) {
        // Then each form shows what is saved now, beside what they changed: see `caughtUp`.
        const { now } = await reload();
        const other = sent.find(
          (one) =>
            one.key !== key && now && caughtUp(one.draft, now.answers, units).clashes !== undefined,
        );
        const found =
          other && now && problemOf(caughtUp(other.draft, now.answers, units), bornOn(user));
        if (found && isHere()) {
          end(false);
          return leadTo(other, found, wrongOn);
        }
      }
      if (code === "impossible" || code === "not_yet") {
        const smoked = sent.find((one) => one.draft.smoking);
        if (smoked?.draft.smoking && isHere()) {
          const found = refusedSmoking(code, smoked.draft.smoking);
          flushSync(() => {
            end(false);
            if (smoked.key === key) setProblem(found);
          });
          if (smoked.key === key) return goToProblem(found);
          return leadTo(smoked, found, wrongOn);
        }
      }
      end(false);
      if (evenIfFailed && isHere()) return done();
      const why = (failed: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
      if (isHere()) {
        setError(refused ?? why("form.failed", "form.unsure"));
      } else {
        tell({
          failed: true,
          text: refused
            ? t("en", "left.health.failed")
            : why("left.health.failed", "left.health.unsure"),
          page: { href: page, name: t("en", "left.health.page") },
        });
      }
      return refocus(opener);
    }
    for (const one of sent) drop(one.key);
    end(true);
    if (isHere()) done();
    else tell({ text: t("en", "left.health.saved") });
  }

  function save(done: () => void, { what: more = {}, all = false, wrongOn }: SaveMore = {}) {
    const found = problemOf(draft, bornOn(user));
    flushSync(() => setProblem(found));
    if (found) return goToProblem(found);
    const sent: Sent[] = [{ key, draft, screen: number }];
    for (const one of all ? unsaved : []) {
      if (one.entry || one.key === key) continue;
      const wrongThere = problemOf(one.draft, bornOn(user));
      if (wrongThere) return leadTo(one, wrongThere, wrongOn);
      sent.push(one);
    }
    const together = Object.assign({}, ...sent.map((one) => one.draft)) as Draft;
    const what = { ...toSend(together, saved, profile.answers), ...more };
    if (Object.keys(what).length === 0) {
      forget();
      return done();
    }
    void send(what, done, { sent, wrongOn });
  }

  const actions: Actions = {
    busy,
    save,
    only: (what, done, evenIfFailed = false) => void send(what, done, { evenIfFailed }),
    forget,
    open: setOpened,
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
  /** The same for a relative. `now` is how many there are. */
  const relativeText = (ended: NoneStatement[], now: number) => {
    const { familyHistoryNone } = { ...saved, ...draft };
    const gone = goneWith(familyHistoryNone, { before: profile.familyHistory.length, now });
    return [addedText(ended, "health.relatives.added"), gone].filter(Boolean).join(" ");
  };
  async function onRecordSaved() {
    // Not the empty form, which could be saved again.
    flushSync(() => setOpened("closing"));
    close(addedText((await reload()).ended, "health.records.added"));
  }
  /**
   * What they tried to save may be there although no answer came, and may have ended an answer.
   * A record that they came to change is there too, maybe since the form before.
   */
  async function onBack(tried: boolean) {
    const isChange = opened !== "closing" && opened?.form === "record" && opened.changes;
    if (!tried && !isChange) return close(null);
    flushSync(() => setOpened("closing"));
    const { ended, now } = await reload();
    if (opened !== "closing" && opened?.form === "relative") {
      const count = now?.familyHistory.length ?? 0;
      return close(count > profile.familyHistory.length ? relativeText(ended, count) : null);
    }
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
      <Settled key="opened" onlyFirst step={JSON.stringify(opened)} className="mt-6">
        {opened.form === "record" ? (
          <RecordInside
            key={opened.changes ?? opened.slot ?? "new"}
            kind={opened.kind}
            {...(opened.slot && { slot: opened.slot })}
            {...(opened.changes && { changes: opened.changes })}
            {...(opened.name && { start: { name: opened.name.trim(), sensitive: true } })}
            page={page}
            onSaved={() => void onRecordSaved()}
            onBack={(tried) => void onBack(tried)}
            onOpen={(changes) => setOpened({ form: "record", kind: opened.kind, changes })}
          />
        ) : (
          <RelativeForm
            id={opened.id}
            page={page}
            // There is one now, at least.
            onSaved={(ended) => close(relativeText(ended, 1))}
            onBack={(tried) => void onBack(tried)}
          />
        )}
      </Settled>
    );
  }
  return (
    <Settled key="questions" onlyFirst step={`${step ?? ""}${turn}`} className="mt-6">
      <div ref={area}>
        <Said className="mb-4">{said}</Said>
        {statement ? <EndedNotice statement={statement} onGone={refocus} /> : null}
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
              settleAgain={() => setTurn((n) => n + 1)}
              clash={(one) =>
                draft.clashes?.includes(one) ? (
                  <Clash of={one} problem={problem} onChoose={(which) => onChosen(one, which)} />
                ) : null
              }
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
function EndedNotice({ statement, onGone }: { statement: NoneStatement; onGone: () => void }) {
  const { profile, change } = useHealth();
  const [failed, setFailed] = useState(false);
  if (!profile.endedAnswers.includes(statement)) return null;

  async function onSeen() {
    setFailed(false);
    try {
      await change({ endedSeen: [statement] });
      onGone();
    } catch {
      setFailed(true);
    }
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
