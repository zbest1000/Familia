"use client";

import { type CopyKey, t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { changedSince, isNotFound, mayHaveWorked } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { flushSync } from "react-dom";

import { MAIN_BUTTON, MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { OnCareTeam } from "@/lib/care-team/on-care-team";
import { CheckLink } from "@/lib/connect/links";
import { useDates } from "@/lib/dates";
import { WrittenBy } from "@/lib/doctor/written-by";
import { DoseTimesLink } from "@/lib/doses/links";
import { useDraft } from "@/lib/drafts";
import { type FieldProblem, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { CALLS } from "@/lib/records/calls";
import {
  type DateParts,
  isBefore,
  partsOfDate,
  todayHere,
  toPartialDate,
} from "@/lib/records/dates";
import { formOf, problemOf } from "@/lib/records/form";
import {
  draftKey,
  editPage,
  label,
  listPage,
  type RecordKind,
  recordPage,
  type SavedRecord,
  valueOf,
} from "@/lib/records/kinds";
import { allOf, marksOf } from "@/lib/records/marks";
import { PartialDate } from "@/lib/records/partial-date";
import { ResultTrend } from "@/lib/records/result-trend";
import { nameOf, type Row, rowsOf } from "@/lib/records/show";
import { useRecord } from "@/lib/records/use-record";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { Settled } from "@/lib/settled";
import { whyFailed } from "@/lib/why-failed";

import type { PartialDate as PartialDateValue } from "@familia/domain";

/** All that is known about one record. It was opened, so it says the name of a sensitive one. */
export function RecordPage({ kind, id }: { kind: RecordKind; id: string }) {
  const { loaded, load, retry } = useRecord(kind, id);
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      {/* The same one before and after loading, because it has the focus. */}
      <KindHead kind={kind}>
        <Heading level={1} className="[overflow-wrap:anywhere]">
          {loaded.is === "here" ? nameOf(kind, loaded.record) : t("en", label(kind, "one"))}
        </Heading>
      </KindHead>
      {loaded.is === "here" ? (
        <Details kind={kind} record={loaded.record} reload={load} />
      ) : (
        <>
          {loaded.is === "failed" ? (
            <LoadFailed
              className="mt-6"
              message={t("en", "records.oneLoadFailed")}
              onRetry={retry}
            />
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
        </>
      )}
      <Link href={listPage(kind)} className="mt-6 inline-flex min-h-11 items-center underline">
        {allOf(kind)}
      </Link>
    </main>
  );
}

function Details({
  kind,
  record,
  reload,
}: {
  kind: RecordKind;
  record: SavedRecord;
  reload: () => Promise<void>;
}) {
  const { locale, day } = useDates();
  const marks = marksOf(kind, record, { onItsPage: true });
  const { source, verificationStatus, sourceUpdatedAt, createdAt } = record;
  return (
    <>
      {marks.length > 0 ? (
        <Text emphasis="secondary" className="mt-1">
          {marks.join(" · ")}
        </Text>
      ) : null}
      <Card className="mt-6">
        <dl className="space-y-3">
          {rowsOf(kind, record, locale).map((row) => (
            <KnownRow key={row.label} row={row} />
          ))}
          <Known name="record.source">
            {t("en", `record.source.${source}` as CopyKey)}
            {verificationStatus === "confirmed" ? (
              <span className="block">{t("en", "record.confirmed")}</span>
            ) : null}
          </Known>
          {source === "clinician_reported" ? <WrittenBy id={record.id} /> : null}
          {sourceUpdatedAt ? (
            <Known name="record.sourceUpdated">{day(sourceUpdatedAt)}</Known>
          ) : null}
          <Known name="record.added">{day(createdAt)}</Known>
          {isSensitive(record) ? (
            <Known name="record.isSensitive">{t("en", "record.isSensitive.yes")}</Known>
          ) : null}
        </dl>
      </Card>
      <OnCareTeam kind={kind} record={record} />
      <CheckLink kind={kind} record={record} />
      <Actions kind={kind} record={record} reload={reload} />
      {kind === "results" ? <ResultTrend key={record.updatedAt} id={record.id} /> : null}
    </>
  );
}

function Known({ name, children }: { name: CopyKey; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-ink-600">{t("en", name)}</dt>
      <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function KnownRow({ row: { label: name, value, original } }: { row: Row }) {
  return (
    <Known name={name}>
      {value ?? t("en", "record.emptyNow")}
      {original === undefined ? null : (
        <span className="block text-sm text-ink-600">
          {original === null
            ? t("en", "record.originalEmpty")
            : t("en", "record.original", { value: original })}
        </span>
      )}
    </Known>
  );
}

/** What a look at the record found after the answer to a request was lost. */
type Look = SavedRecord | "gone" | "unknown";

/** What they are asked about, below the record. */
type Asking = "remove" | "complete" | null;

const RED_BUTTON =
  "min-h-11 rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50";

const stopIn = (record: SavedRecord): DateParts =>
  partsOfDate(valueOf(record, "stopDate") as PartialDateValue);

/** The day they stopped, as it is suggested: one that is saved, unless it was only planned. */
function suggestedStop(record: SavedRecord): { parts: DateParts; isSaved: boolean } {
  const saved = valueOf(record, "stopDate") as PartialDateValue;
  const today = todayHere();
  if (saved && !isBefore(today, saved.value)) return { parts: stopIn(record), isSaved: true };
  return { parts: partsOfDate({ value: today, precision: "day" }), isSaved: false };
}

function Actions({
  kind,
  record,
  reload,
}: {
  kind: RecordKind;
  record: SavedRecord;
  reload: () => Promise<void>;
}) {
  const { id } = record;
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const calls = CALLS[kind];
  const router = useRouter();
  const [asking, setAsking] = useState<Asking>(null);
  /** The question that was open last: its button gets the focus back. */
  const [asked, setAsked] = useState<Asking>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The answer was lost, so what they asked for may have been done, or still be done. */
  const [isUnsure, setUnsure] = useState(false);
  const [stop, setStop] = useState(() => suggestedStop(record));
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const { busy, begin, end, isHere, tell } = useSaving(`page:${kind}:${id}`);
  const [change, , forgetChange, changeNow] = useDraft<unknown>(draftKey(kind, id), null);

  function ask(now: Asking) {
    if (now === "complete") setStop(suggestedStop(record));
    setAsking(now);
    if (now) setAsked(now);
    setSaid(null);
    setError(null);
    setUnsure(false);
    setProblem(null);
    refocus();
  }

  /** Why not, unless they are offline: then nothing was sent. */
  const why = (err: unknown, failed: CopyKey) =>
    navigator.onLine ? whyFailed(err, t("en", failed)) : t("en", "record.offline");

  /** How it is now. It says nothing about a request that may still be on its way. */
  async function look(): Promise<Look> {
    try {
      return await calls.get(id);
    } catch (err) {
      return isNotFound(err) ? "gone" : "unknown";
    }
  }

  function onRemoved() {
    // What they were changing in it has nowhere to go. But if they typed it since, it stays, and
    // its form says that the record is gone.
    if (changeNow() === change) forgetChange();
    end(true);
    tell({ text: t("en", "left.removal.done") });
    if (isHere()) router.replace(listPage(kind));
  }

  function onNotRemoved(opener: Element | null, here: string, unsure: boolean) {
    if (isHere()) {
      setError(here);
      setUnsure(unsure);
    } else {
      const page = { href: recordPage(kind, id), name: t("en", "left.record.page") };
      const left = unsure ? "left.removal.unsure" : "left.removal.failed";
      tell({ failed: true, text: t("en", left), page });
    }
    end(false);
    refocus(opener);
  }

  /** After a lost answer: only "gone" is certain. */
  async function lookIfRemoved(opener: Element | null) {
    const now = await look();
    if (now === "gone") return onRemoved();
    const message = now === "unknown" ? "record.removeUnsure" : "record.removeNotYet";
    onNotRemoved(opener, t("en", message), true);
  }

  async function onRemove() {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    const wasOnline = navigator.onLine;
    try {
      await calls.remove(id);
    } catch (err) {
      if (isNotFound(err)) return onRemoved();
      if (wasOnline && mayHaveWorked(err)) return lookIfRemoved(opener);
      return onNotRemoved(opener, why(err, "record.removeFailed"), isUnsure);
    }
    onRemoved();
  }

  /** The page shows what is saved now, and the question is over. */
  async function onCompleted(message: CopyKey, isDone: boolean) {
    await reload();
    setAsking(null);
    setSaid(isDone ? t("en", message) : null);
    setError(isDone ? null : t("en", message));
    setUnsure(false);
    end(isDone);
    refocus();
  }

  function onNotCompleted(opener: Element | null, message: string, unsure: boolean) {
    setError(message);
    setUnsure(unsure);
    end(false);
    refocus(opener);
  }

  async function lookIfCompleted(opener: Element | null) {
    const now = await look();
    if (now === "gone") {
      end(true);
      return reload();
    }
    if (now !== "unknown" && now.status === "completed") {
      return onCompleted("record.completed", true);
    }
    const message = now === "unknown" ? "record.completeUnsure" : "record.completeNotYet";
    onNotCompleted(opener, t("en", message), true);
  }

  async function onComplete(e: FormEvent) {
    e.preventDefault();
    const saved = formOf(kind, record);
    const texts = { ...saved.texts, status: "completed" };
    const found = problemOf(
      kind,
      { ...saved, texts, dates: { ...saved.dates, stopDate: stop.parts } },
      saved,
    );
    flushSync(() => setProblem(found));
    if (found) return goToProblem(found);
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    const wasOnline = navigator.onLine;
    try {
      // Only this, and always the date: without it, the API would end a planned one today.
      const stopDate = toPartialDate(stop.parts);
      const change = { status: "completed", stopDate, ifUpdatedAt: record.updatedAt };
      await calls.update(id, change);
    } catch (err) {
      const now = (await changedSince(err)) as SavedRecord | null;
      if (now) {
        const isThere = now.status === "completed";
        // The same, so it may be their own, of which the answer was lost.
        const isSame = toPartialDate(stop.parts)?.value === toPartialDate(stopIn(now))?.value;
        if (isThere && isSame) return onCompleted("record.completed", true);
        return onCompleted(isThere ? "record.completeThere" : "record.completeChanged", false);
      }
      if (isNotFound(err)) {
        end(true);
        return reload();
      }
      if (wasOnline && mayHaveWorked(err)) return lookIfCompleted(opener);
      return onNotCompleted(opener, why(err, "record.completeFailed"), isUnsure);
    }
    await onCompleted("record.completed", true);
  }

  async function onLook() {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    await (asking === "remove" ? lookIfRemoved(opener) : lookIfCompleted(opener));
  }

  if (asking) {
    const isRemoval = asking === "remove";
    const what = (
      <>
        {error ? (
          <Text role="alert" emphasis="error" className="mt-2 text-sm">
            {error}
          </Text>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={() => ask(null)} className={SECOND_BUTTON}>
            {/* It can't be kept any more if it is being removed. */}
            {t("en", isRemoval && !isUnsure ? "record.removeNo" : "action.notNow")}
          </button>
          {isUnsure ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onLook()}
              className={SECOND_BUTTON}
            >
              {t("en", "record.lookAgain")}
            </button>
          ) : null}
          {isRemoval ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRemove()}
              className={RED_BUTTON}
            >
              {t("en", "record.removeYes")}
            </button>
          ) : (
            <button type="submit" disabled={busy} className={MAIN_BUTTON.replace("mt-2 ", "")}>
              {t("en", busy ? "form.saving" : "action.save")}
            </button>
          )}
        </div>
      </>
    );
    return (
      <div ref={area}>
        <Card className="mt-4">
          <Settled key={asking}>
            <Heading level={2} data-focus tabIndex={-1} className="!text-xl outline-none">
              {t("en", isRemoval ? "record.removeTitle" : "record.completeTitle")}
            </Heading>
            {isRemoval ? (
              <>
                <Text className="mt-2">{t("en", "record.removeAbout")}</Text>
                {what}
              </>
            ) : (
              <form noValidate onSubmit={(e) => void onComplete(e)}>
                <Text className="mb-4 mt-2">
                  {t("en", `record.completeAbout.${stop.isSaved ? "saved" : "today"}`)}
                </Text>
                <fieldset disabled={busy} className="min-w-0">
                  <PartialDate
                    id="stopDate"
                    label={t("en", "record.stopped")}
                    value={stop.parts}
                    onChange={(parts) => {
                      setStop({ ...stop, parts });
                      setProblem(null);
                    }}
                    problem={problem}
                  />
                </fieldset>
                {what}
              </form>
            )}
          </Settled>
        </Card>
      </div>
    );
  }
  const canComplete = kind === "medications" && ["active", "unknown"].includes(record.status);
  return (
    <div ref={area}>
      <Said>{said}</Said>
      <Said failed>{error}</Said>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={editPage(kind, id)} className={MAIN_LINK}>
          {t("en", "record.change")}
        </Link>
        {canComplete ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => ask("complete")}
            {...(!said && !error && asked === "complete" ? { "data-focus": true } : {})}
            className={`${SECOND_BUTTON} bg-white`}
          >
            {t("en", "record.complete")}
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={() => ask("remove")}
          {...(!said && !error && asked !== "complete" ? { "data-focus": true } : {})}
          className={`${SECOND_BUTTON} bg-white`}
        >
          {t("en", "record.remove")}
        </button>
      </div>
      {canComplete ? <DoseTimesLink id={id} /> : null}
    </div>
  );
}
