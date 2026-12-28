"use client";

import { type CopyKey, t } from "@familia/copy";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { draftKey, editPage, LIST, nameOf, onePage, symptomInWords } from "@/lib/check-ins/answers";
import { useCheckIn } from "@/lib/check-ins/use-check-in";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { Settled } from "@/lib/settled";
import { whyFailed } from "@/lib/why-failed";

import type { CheckIn, CheckInQuestion } from "@familia/domain";

/** All that was said in one check-in, and the way to correct or delete it. */
export function CheckInPage({ id }: { id: string }) {
  const { loaded, retry } = useCheckIn(id);
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "journal.one")}</Heading>
      {loaded.is === "here" ? (
        <>
          <Details saved={loaded.saved} />
          <Actions id={id} />
        </>
      ) : loaded.is === "failed" ? (
        <LoadFailed className="mt-6" message={t("en", "journal.one.loadFailed")} onRetry={retry} />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t("en", loaded.is === "gone" ? "journal.one.notFound" : "state.loading")}
        </Text>
      )}
      <AllLink />
    </main>
  );
}

export const AllLink = () => (
  <Link href={LIST} className="mt-6 inline-flex min-h-11 items-center underline">
    {t("en", "journal.all")}
  </Link>
);

function Details({ saved }: { saved: CheckIn }) {
  const { moment } = useDates();
  // The three that everyone is asked, also without an answer: that is not a 0.
  const asked: CheckInQuestion[] = ["pain", "mental", "energy"];
  if (saved.physical !== null) asked.push("physical");
  return (
    <Card className="mt-6">
      <dl className="space-y-3">
        <Said name={t("en", "journal.one.when")}>{moment(saved.scoredAt)}</Said>
        {asked.map((question) => (
          <Said key={question} name={nameOf(question)}>
            {/* eslint-disable-next-line security/detect-object-injection -- one of four names */}
            {scoreInWords(question, saved[question])}
          </Said>
        ))}
        {saved.symptoms.length > 0 ? (
          <Said name={t("en", "journal.symptoms")}>
            {saved.symptoms.map(symptomInWords).join(", ")}
          </Said>
        ) : null}
        {saved.freeText?.trim() ? (
          <Said name={t("en", "journal.note")}>{saved.freeText}</Said>
        ) : null}
      </dl>
    </Card>
  );
}

/** Such as "7 of 10", with what the ends of the scale mean. */
function scoreInWords(question: CheckInQuestion, value: number | null): string {
  if (value === null) return t("en", "checkin.notAnswered");
  const number = t("en", "journal.score", { value });
  if (value === (question === "pain" ? 0 : 1)) {
    return `${number} (${t("en", `journal.${question}.low`)})`;
  }
  return value === 10 ? `${number} (${t("en", `journal.${question}.high`)})` : number;
}

function Said({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-ink-600">{name}</dt>
      <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

const RED_BUTTON =
  "min-h-11 rounded-3xl bg-red-700 px-5 py-2 text-base font-medium text-white hover:bg-red-800 disabled:opacity-50";

function Actions({ id }: { id: string }) {
  const router = useRouter();
  const [isAsking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The answer was lost, so it may be gone, or still go. */
  const [isUnsure, setUnsure] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const { busy, begin, end, isHere, tell } = useSaving(`page:${draftKey(id)}`);
  const [, , forgetChange] = useDraft<unknown>(draftKey(id), null);

  function ask(now: boolean) {
    setAsking(now);
    setError(null);
    setUnsure(false);
    refocus();
  }

  function onDeleted() {
    // What they were correcting in it has nowhere to go.
    forgetChange();
    end(true);
    tell({ text: t("en", "journal.left.deleted") });
    if (isHere()) router.replace(LIST);
  }

  function onNotDeleted(opener: Element | null, here: string, unsure: boolean) {
    if (isHere()) {
      setError(here);
      setUnsure(unsure);
    } else {
      const left: CopyKey = unsure ? "journal.left.deleteUnsure" : "journal.left.notDeleted";
      const page = { href: onePage(id), name: t("en", "left.checkIn.page") };
      tell({ failed: true, text: t("en", left), page });
    }
    end(false);
    refocus(opener);
  }

  /** After a lost answer: only that it is gone is certain. */
  async function look(opener: Element | null) {
    try {
      await api.getCheckIn(id);
      onNotDeleted(opener, t("en", "journal.delete.notYet"), true);
    } catch (err) {
      if (isNotFound(err)) return onDeleted();
      onNotDeleted(opener, t("en", "journal.delete.unsure"), true);
    }
  }

  async function onDelete() {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    const wasOnline = navigator.onLine;
    try {
      await api.deleteCheckIn(id);
    } catch (err) {
      if (isNotFound(err)) return onDeleted();
      if (wasOnline && mayHaveWorked(err)) return look(opener);
      const why = navigator.onLine
        ? whyFailed(err, t("en", "journal.delete.failed"))
        : t("en", "record.offline");
      return onNotDeleted(opener, why, isUnsure);
    }
    onDeleted();
  }

  async function onLook() {
    const opener = document.activeElement;
    if (!begin()) return;
    setError(null);
    await look(opener);
  }

  if (!isAsking) {
    return (
      <div ref={area} className="mt-4 flex flex-wrap gap-3">
        <Link href={editPage(id)} className={MAIN_LINK}>
          {t("en", "journal.correct")}
        </Link>
        <button
          type="button"
          data-focus
          disabled={busy}
          onClick={() => ask(true)}
          className={SECOND_BUTTON}
        >
          {t("en", "journal.delete")}
        </button>
      </div>
    );
  }
  return (
    <div ref={area}>
      <Card className="mt-4">
        <Settled>
          <Heading level={2} data-focus tabIndex={-1} className="!text-xl outline-none">
            {t("en", "journal.delete.title")}
          </Heading>
          <Text className="mt-2">{t("en", "journal.delete.about")}</Text>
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
              {/* It can't be kept any more if it is being deleted. */}
              {t("en", isUnsure ? "action.notNow" : "journal.delete.no")}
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
            <button
              type="button"
              disabled={busy}
              onClick={() => void onDelete()}
              className={RED_BUTTON}
            >
              {t("en", "journal.delete.yes")}
            </button>
          </div>
        </Settled>
      </Card>
    </div>
  );
}
