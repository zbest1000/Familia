"use client";

import { type CopyKey, t } from "@familia/copy";
import { changedSince, connectProblem, isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON, SECOND_LINK } from "@/lib/buttons";
import { CHECK_PAGE, checkPage } from "@/lib/connect/pages";
import { useDates } from "@/lib/dates";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { CALLS } from "@/lib/records/calls";
import { editPage, label, type RecordKind } from "@/lib/records/kinds";
import { marksOf } from "@/lib/records/marks";
import { nameOf, rowsOf } from "@/lib/records/show";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSaving } from "@/lib/saving";
import { Settled } from "@/lib/settled";
import { whyNotSaved } from "@/lib/why-failed";

import type { OpenedToCheck } from "@familia/sdk";

type Loaded = { is: "loading" | "failed" | "gone" } | { is: "here"; opened: OpenedToCheck };

/** What we understood beside what the other system sent, and whether it is right. */
export function CheckOne({ kind, id }: { kind: RecordKind; id: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ is: "loading" });

  const load = useCallback(async () => {
    try {
      setLoaded({ is: "here", opened: await api.getRecordToCheck(kind, id) });
    } catch (err) {
      setLoaded({ is: isNotFound(err) ? "gone" : "failed" });
    }
  }, [kind, id]);
  useEffect(() => void load(), [load]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <KindHead kind={kind}>
        <Heading level={1} className="[overflow-wrap:anywhere]">
          {loaded.is === "here" ? nameOf(kind, loaded.opened.record) : t("en", label(kind, "one"))}
        </Heading>
      </KindHead>
      {loaded.is === "here" ? (
        <>
          <Facts opened={loaded.opened} />
          <Answer key={id} opened={loaded.opened} reload={load} />
        </>
      ) : loaded.is === "failed" ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "connect.one.loadFailed")}
          onRetry={() => {
            setLoaded({ is: "loading" });
            void load();
          }}
        />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t("en", loaded.is === "gone" ? "connect.check.gone" : "state.loading")}
        </Text>
      )}
      <Link href={CHECK_PAGE} className="mt-6 inline-flex min-h-11 items-center underline">
        {t("en", "connect.check.back")}
      </Link>
    </main>
  );
}

function Facts({ opened }: { opened: OpenedToCheck }) {
  const { kind, record, system, lines, isOwnerMissing, isWithdrawn } = opened;
  const { locale } = useDates();
  const marks = marksOf(kind, record, { onItsPage: true });
  const rows = rowsOf(kind, record, locale);
  const isAnyDoubtful = lines.some((line) => line.isDoubtful);
  return (
    <>
      {system ? (
        <Text emphasis="secondary" className="mt-1 [overflow-wrap:anywhere]">
          {t("en", "connect.check.from", { name: system })}
        </Text>
      ) : null}
      {isWithdrawn ? (
        <Text role="alert" emphasis="error" className="mt-4">
          {t("en", "connect.one.withdrawn")}
        </Text>
      ) : null}
      {isOwnerMissing ? <Text className="mt-4">{t("en", "connect.one.noOwner")}</Text> : null}
      {record.changedByUser ? (
        <Text className="mt-4">{t("en", "connect.one.changedHere")}</Text>
      ) : null}
      <Card className="mt-6">
        <Heading level={2} className="!text-xl">
          {t("en", "connect.one.understood")}
        </Heading>
        <Text className="mt-2 font-semibold [overflow-wrap:anywhere]">{nameOf(kind, record)}</Text>
        {marks.length > 0 ? <Text emphasis="secondary">{marks.join(" · ")}</Text> : null}
        <dl className="mt-3 space-y-3">
          {rows.map((row) => (
            <div key={row.label}>
              <dt className="text-sm text-ink-600">{t("en", row.label)}</dt>
              <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                {row.value ?? t("en", "record.emptyNow")}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
      {lines.length > 0 ? (
        <Card className="mt-4">
          <Heading level={2} className="!text-xl">
            {t("en", "connect.one.original")}
          </Heading>
          <Text emphasis="secondary" className="mt-1 text-sm">
            {t("en", isAnyDoubtful ? "connect.one.originalAbout" : "connect.one.originalPlain")}
          </Text>
          <dl className="mt-3 space-y-3">
            {lines.map(({ label: name, texts, isDoubtful }, at) => (
              // The same name can come twice, and the list never changes its order.
              <div
                key={`${at}:${name}`}
                className={isDoubtful ? "border-l-4 border-ink-900 pl-3" : ""}
              >
                <dt className="text-sm text-ink-600">{name}</dt>
                {isDoubtful ? (
                  <dd className="font-semibold">{t("en", "connect.one.doubt")}</dd>
                ) : null}
                {texts.map((text, i) => (
                  <dd key={`${i}:${text}`} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {text}
                  </dd>
                ))}
                {texts.length === 0 ? <dd>{t("en", "connect.one.nothingReadable")}</dd> : null}
              </div>
            ))}
          </dl>
        </Card>
      ) : null}
    </>
  );
}

function Answer({ opened, reload }: { opened: OpenedToCheck; reload: () => Promise<void> }) {
  const { kind, record, next, isWithdrawn } = opened;
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  // One key for all of them, so that a new message replaces the last.
  const { busy, begin, end, tell } = useSaving("page:connect:check");
  const { area, refocus } = useRefocus<HTMLDivElement>();

  function goOn(done: CopyKey) {
    tell({ text: t("en", next ? done : "connect.one.allDone") });
    end(true);
    router.replace(next ? checkPage(next.kind, next.id) : CHECK_PAGE);
  }

  async function onYes() {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    try {
      await api.confirmRecord(kind, record.id, record.updatedAt);
    } catch (err) {
      const isOther =
        (await changedSince(err)) !== null || (await connectProblem(err)) === "withdrawn";
      setError(
        isOther ? t("en", "connect.one.changed") : whyNotSaved(err, t("en", "connect.one.failed")),
      );
      // Then it shows the new one, or that it is gone.
      if (isOther || isNotFound(err)) await reload();
      end(false);
      return refocus(isOther ? null : opener);
    }
    goOn("connect.one.done");
  }

  return (
    // The next record has its buttons in the same place, and nobody has read it yet.
    <Settled className="mt-6">
      <div ref={area}>
        <Heading level={2} className="!text-xl">
          {t("en", "connect.one.title")}
        </Heading>
        <Said failed>{error}</Said>
        {isWithdrawn ? null : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onYes()}
            className={MAIN_BUTTON}
          >
            {t("en", "connect.one.yes")}
          </button>
        )}
        <div className="mt-3 flex flex-wrap gap-3">
          <Link href={editPage(kind, record.id)} className={SECOND_LINK}>
            {t("en", "connect.one.change")}
          </Link>
          <AskFirst
            open={t("en", "connect.one.remove")}
            label={t("en", "connect.one.removeLabel")}
            title={t("en", "record.removeTitle")}
            yes={t("en", "record.removeYes")}
            no={t("en", "record.removeNo")}
            failed={t("en", "record.removeFailed")}
            onYes={async () => {
              // eslint-disable-next-line security/detect-object-injection -- one of five names
              await CALLS[kind].remove(record.id).catch((err: unknown) => {
                if (!isNotFound(err)) throw err;
              });
              goOn("connect.one.removed");
            }}
          >
            <Text className="text-sm">{t("en", "record.removeAbout")}</Text>
          </AskFirst>
        </div>
      </div>
    </Settled>
  );
}
