"use client";

import { type CopyKey, t } from "@familia/copy";
import { type CheckIn, TEXT_LIMITS } from "@familia/domain";
import { changedSince, isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import {
  type Answers,
  answersOf,
  draftKey,
  editPage,
  isNothing,
  LIST,
  onePage,
  saysTheSame,
  toSend,
} from "@/lib/check-ins/answers";
import { CheckInFields } from "@/lib/check-ins/fields";
import { InShort } from "@/lib/check-ins/in-short";
import { AllLink } from "@/lib/check-ins/one-page";
import { useCheckIn } from "@/lib/check-ins/use-check-in";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { type FieldProblem, findProblem, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { Settled } from "@/lib/settled";
import { whyNotSurelySaved } from "@/lib/why-failed";

/** What they entered, and the `updatedAt` of the check-in that it corrects. */
type Draft = { answers: Answers; since: string };

/** The form of the check-in once more, with what was answered. */
export function EditCheckInPage({ id }: { id: string }) {
  const { loaded, retry } = useCheckIn(id);
  const [draft] = useDraft<Draft | null>(draftKey(id), null);
  const isGone = loaded.is === "gone";
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "journal.edit")}</Heading>
      {loaded.is === "here" || (isGone && draft) ? (
        <EditForm id={id} loaded={loaded.is === "here" ? loaded.saved : null} />
      ) : loaded.is === "failed" ? (
        <LoadFailed className="mt-6" message={t("en", "journal.one.loadFailed")} onRetry={retry} />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t("en", isGone ? "journal.one.notFound" : "state.loading")}
        </Text>
      )}
      <AllLink />
    </main>
  );
}

/** `loaded` is null if it was deleted elsewhere. What they entered then stays to be read. */
function EditForm({ id, loaded }: { id: string; loaded: CheckIn | null }) {
  const router = useRouter();
  const { moment } = useDates();
  const key = draftKey(id);
  const [draft, setDraft, forget, draftNow] = useDraft<Draft | null>(key, null);
  const { busy, begin, end, isHere, tell } = useSaving(key);
  const [saved, setSaved] = useState(loaded);
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const [tried, setTried] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const before = saved ? answersOf(saved) : undefined;
  const answers = draft?.answers ?? before;
  const isOlder = draft !== null && saved !== null && draft.since !== saved.updatedAt;
  // Then it was their own correction, of which the answer was lost.
  const isSavedAlready = isOlder && saysTheSame(draft.answers, answersOf(saved));
  useEffect(() => {
    if (isSavedAlready) forget();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `forget` is new each time
  }, [isSavedAlready]);
  const hasChanged = isOlder && !isSavedAlready;
  if (!answers) return null;
  const nothing = isNothing(answers);

  function set(some: Partial<Answers>) {
    if (!answers || !saved) return;
    const next = { ...answers, ...some };
    setProblem(null);
    setError(null);
    // While they have to choose, it goes on being a correction of the older one.
    const since = draft?.since ?? saved.updatedAt;
    setDraft(
      since === saved.updatedAt && saysTheSame(next, answersOf(saved))
        ? null
        : { answers: next, since },
    );
  }

  function onSaved() {
    if (draftNow() === draft) forget();
    end(true);
    tell({ text: t("en", "journal.left.saved") });
    if (isHere()) router.replace(onePage(id));
  }

  async function save(over: string) {
    if (!answers || !saved) return;
    const found = findProblem([
      {
        id: "note",
        label: t("en", "checkin.note"),
        value: answers.freeText,
        limit: TEXT_LIMITS.checkInNote,
      },
    ]);
    flushSync(() => {
      setTried(nothing);
      setError(null);
      setProblem(found);
    });
    if (found) return goToProblem(found);
    if (nothing) return;
    if (!draft) return router.replace(onePage(id));
    const opener = document.activeElement;
    if (!begin()) return;
    const wasOnline = navigator.onLine;
    const failed = (here: string | null, left: string) => {
      if (isHere()) setError(here);
      else {
        const page = { href: editPage(id), name: t("en", "left.checkIn.page") };
        tell({ failed: true, text: left, page });
      }
      end(false);
      refocus(here === null ? null : opener);
    };
    try {
      await api.updateCheckIn(id, { ...toSend(answers), ifUpdatedAt: over });
      onSaved();
    } catch (err) {
      const now = (await changedSince(err)) as CheckIn | null;
      if (now) {
        if (saysTheSame(answers, answersOf(now))) return onSaved();
        setSaved(now);
        return failed(null, t("en", "journal.left.changed"));
      }
      if (isNotFound(err)) {
        setSaved(null);
        return failed(null, t("en", "journal.left.changed"));
      }
      const why = (no: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", no), unsure: t("en", unsure) });
      failed(why("form.failed", "form.unsure"), why("left.checkIn.failed", "left.checkIn.unsure"));
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (saved && !hasChanged) void save(saved.updatedAt);
  }

  function onUseSaved() {
    forget();
    setError(null);
    refocus();
  }

  return (
    <div ref={area}>
      {saved ? (
        <Text data-focus={!hasChanged || undefined} tabIndex={-1} className="mt-2 outline-none">
          {t("en", "journal.edit.intro", { when: moment(saved.scoredAt) })}
        </Text>
      ) : (
        <Text role="alert" data-focus tabIndex={-1} emphasis="error" className="mt-2 outline-none">
          {t("en", "journal.edit.gone")}
        </Text>
      )}
      <Card className="mt-6">
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <fieldset disabled={busy || !saved} className="flex min-w-0 flex-col gap-6">
            <CheckInFields
              answers={answers}
              {...(before && { saved: before })}
              onChange={set}
              problem={problem}
            />
          </fieldset>
          {tried && nothing ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {t("en", "journal.edit.nothing")}
            </Text>
          ) : null}
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}
          {hasChanged ? (
            <Settled className="rounded-2xl border border-ink-300 p-4">
              <Text role="alert" data-focus tabIndex={-1} className="outline-none">
                {t("en", "journal.edit.changed")}
              </Text>
              <p className="mt-3 [overflow-wrap:anywhere]">
                <span className="block font-medium">{t("en", "journal.edit.changed.there")}</span>
                <InShort saved={saved} />
              </p>
              {saved.freeText?.trim() ? (
                <p className="mt-1 whitespace-pre-wrap text-ink-600 [overflow-wrap:anywhere]">
                  {saved.freeText}
                </p>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void save(saved.updatedAt)}
                  className={SECOND_BUTTON}
                >
                  {t("en", "journal.edit.changed.mine")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onUseSaved}
                  className={SECOND_BUTTON}
                >
                  {t("en", "journal.edit.changed.theirs")}
                </button>
              </div>
            </Settled>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              {saved ? (
                <button type="submit" disabled={busy} className={MAIN_BUTTON.replace("mt-2 ", "")}>
                  {t("en", busy ? "form.saving" : "action.save")}
                </button>
              ) : null}
              {draft || !saved ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    forget();
                    router.replace(saved ? onePage(id) : LIST);
                  }}
                  className={SECOND_BUTTON}
                >
                  {t("en", "form.discard")}
                </button>
              ) : null}
            </div>
          )}
        </form>
      </Card>
    </div>
  );
}
