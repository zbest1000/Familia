"use client";

import { type CopyKey, t } from "@familia/copy";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { LoadFailed } from "@/lib/load-failed";
import { CALLS } from "@/lib/records/calls";
import {
  draftKey,
  editPage,
  isSensitive,
  label,
  listPage,
  type RecordKind,
  recordPage,
  type SavedRecord,
} from "@/lib/records/kinds";
import { allOf, marksOf } from "@/lib/records/marks";
import { nameOf, type Row, rowsOf } from "@/lib/records/show";
import { useRecord } from "@/lib/records/use-record";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { Settled } from "@/lib/settled";
import { whyFailed } from "@/lib/why-failed";

/** All that is known about one record. It was opened, so it says the name of a sensitive one. */
export function RecordPage({ kind, id }: { kind: RecordKind; id: string }) {
  const { loaded, load, retry } = useRecord(kind, id);
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      {/* The same one before and after loading, because it has the focus. */}
      <Heading level={1} className="[overflow-wrap:anywhere]">
        {loaded.is === "here" ? nameOf(kind, loaded.record) : t("en", label(kind, "one"))}
      </Heading>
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
              {t("en", loaded.is === "gone" ? "record.gone" : "state.loading")}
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
  const marks = marksOf(kind, record);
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
          {sourceUpdatedAt ? (
            <Known name="record.sourceUpdated">{day(sourceUpdatedAt)}</Known>
          ) : null}
          <Known name="record.added">{day(createdAt)}</Known>
          {isSensitive(record) ? (
            <Known name="record.isSensitive">{t("en", "record.isSensitive.yes")}</Known>
          ) : null}
        </dl>
      </Card>
      <Actions kind={kind} record={record} reload={reload} />
    </>
  );
}

function Known({ name, children }: { name: CopyKey; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-zinc-600">{t("en", name)}</dt>
      <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function KnownRow({ row: { label: name, value, original } }: { row: Row }) {
  return (
    <Known name={name}>
      {value ?? t("en", "record.emptyNow")}
      {original === undefined ? null : (
        <span className="block text-sm text-zinc-600">
          {original === null
            ? t("en", "record.originalEmpty")
            : t("en", "record.original", { value: original })}
        </span>
      )}
    </Known>
  );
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
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const { busy, begin, end, isHere, tell } = useSaving(`page:${kind}:${id}`);
  const [, , forgetChange] = useDraft<unknown>(draftKey(kind, id), null);

  function ask(now: boolean) {
    setAsking(now);
    setSaid(null);
    setError(null);
    refocus();
  }

  /** Why not, unless they are offline: then nothing was sent. */
  const why = (err: unknown, failed: CopyKey) =>
    navigator.onLine ? whyFailed(err, t("en", failed)) : t("en", "record.offline");

  /** Whether it is still there, once the answer was lost. */
  async function look(): Promise<SavedRecord | "gone" | "unknown"> {
    try {
      return await calls.get(id);
    } catch (err) {
      return isNotFound(err) ? "gone" : "unknown";
    }
  }

  async function onRemove() {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    const wasOnline = navigator.onLine;
    let problem: { here: string; left: CopyKey } | null = null;
    try {
      await calls.remove(id);
    } catch (err) {
      if (!isNotFound(err)) {
        const now = wasOnline && mayHaveWorked(err) ? await look() : record;
        if (now === "unknown") {
          problem = { here: t("en", "record.removeUnsure"), left: "left.removal.unsure" };
        } else if (now !== "gone") {
          problem = { here: why(err, "record.removeFailed"), left: "left.removal.failed" };
        }
      }
    }
    end(problem === null);
    if (problem) {
      const { here, left } = problem;
      if (isHere()) setError(here);
      else {
        const page = { href: recordPage(kind, id), name: t("en", "left.record.page") };
        tell({ failed: true, text: t("en", left), page });
      }
      return refocus(opener);
    }
    // What they were changing in it has nowhere to go.
    forgetChange();
    tell({ text: t("en", "left.removal.done") });
    if (isHere()) router.replace(listPage(kind));
  }

  async function onComplete() {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    const wasOnline = navigator.onLine;
    let problem: string | null = null;
    try {
      // Only this: a change of how it is, and nothing that they said.
      await calls.update(id, { status: "completed" });
    } catch (err) {
      const now = wasOnline && mayHaveWorked(err) ? await look() : record;
      if (now === "unknown") problem = t("en", "record.completeUnsure");
      else if (now !== "gone" && now.status !== "completed" && !isNotFound(err)) {
        problem = why(err, "record.completeFailed");
      }
    }
    if (problem) {
      setError(problem);
      end(false);
      return refocus(opener);
    }
    setSaid(t("en", "record.completed"));
    await reload();
    end(true);
    refocus();
  }

  if (asking) {
    return (
      <div ref={area}>
        <Card className="mt-4">
          <Settled>
            <Heading level={2} data-focus tabIndex={-1} className="!text-xl outline-none">
              {t("en", "record.removeTitle")}
            </Heading>
            <Text className="mt-2">{t("en", "record.removeAbout")}</Text>
            {error ? (
              <Text role="alert" emphasis="error" className="mt-2 text-sm">
                {error}
              </Text>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => ask(false)}
                className={SECOND_BUTTON}
              >
                {t("en", "record.removeNo")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onRemove()}
                className="min-h-11 rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {t("en", "record.removeYes")}
              </button>
            </div>
          </Settled>
        </Card>
      </div>
    );
  }
  const canComplete = kind === "medications" && ["active", "unknown"].includes(record.status);
  return (
    <div ref={area}>
      <Said>{said}</Said>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-4 text-sm">
          {error}
        </Text>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={editPage(kind, id)} className={MAIN_LINK}>
          {t("en", "record.change")}
        </Link>
        {canComplete ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onComplete()}
            className={`${SECOND_BUTTON} bg-white`}
          >
            {t("en", "record.complete")}
          </button>
        ) : null}
        {/* It gets the focus back when they keep the record. */}
        <button
          type="button"
          disabled={busy}
          onClick={() => ask(true)}
          {...(said ? {} : { "data-focus": true })}
          className={`${SECOND_BUTTON} bg-white`}
        >
          {t("en", "record.remove")}
        </button>
      </div>
    </div>
  );
}
