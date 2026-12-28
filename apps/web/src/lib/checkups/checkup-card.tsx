"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useId, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { SECOND_BUTTON, SECOND_LINK } from "@/lib/buttons";
import { DoneForm, NextForm } from "@/lib/checkups/forms";
import { useSend } from "@/lib/checkups/use-send";
import {
  aboutOf,
  everyInWords,
  missingInWords,
  nameOf,
  reasonInWords,
  timesInWords,
} from "@/lib/checkups/words";
import { useDates } from "@/lib/dates";
import { dateInWords } from "@/lib/records/dates";
import { useRefocus } from "@/lib/refocus";

import type { CopyKey } from "@familia/copy";
import type { Checkup, Checkups } from "@familia/domain";

/** Takes the list as it is after a change, and what to say about it. */
export type OnChanged = (checkups: Checkups, said: CopyKey) => void;

/**
 * One that the person added may have a name that others should not see. Then only its status is
 * there, until they open it.
 */
export function CheckupCard({ checkup, onChanged }: { checkup: Checkup; onChanged: OnChanged }) {
  const [isOpen, setIsOpen] = useState(checkup.section !== "own" || !checkup.isSensitive);
  const { locale } = useDates();
  const [form, setForm] = useState<"done" | "next" | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const { busy, error, send } = useSend(`checkup:hide:${checkup.id}`);
  const id = useId();
  const name = nameOf(checkup);
  const { status, isHidden, missing, sources } = checkup;
  // Our words about it are a suggestion too, and never stand without their source.
  const about = sources.length > 0 ? aboutOf(checkup) : null;
  // The two questions about sexual health are on this page. All others are health answers.
  const isAsked = missing.some(
    ({ fact, answer }) =>
      answer === "not_answered" && fact !== "sexually_active" && fact !== "higher_chance",
  );

  const open = (what: typeof form) => {
    setForm(what);
    refocus();
  };
  const formProps = {
    checkup,
    onCancel: () => open(null),
    onSaved: (all: Checkups) => {
      setForm(null);
      onChanged(all, "checkups.done.saved");
    },
  };

  async function onHide() {
    const all = await send(() => api.changeCheckup({ checkup: checkup.id, isHidden: !isHidden }));
    if (all) onChanged(all, isHidden ? "checkups.shown" : "checkups.hidden");
  }

  const head = (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <Heading
        level={3}
        id={id}
        data-focus={form ? undefined : true}
        tabIndex={-1}
        className="min-w-0 break-words outline-none"
      >
        {isOpen ? name : t("en", "checkups.sensitive")}
      </Heading>
      <span className="rounded-full border border-ink-300 px-3 py-0.5 text-sm">
        {t("en", `checkups.status.${status}`)}
      </span>
    </div>
  );
  if (!isOpen) {
    return (
      <li>
        <Card>
          <div ref={area}>
            {head}
            <Text emphasis="secondary" className="mt-1">
              {t("en", "checkups.sensitiveHint")}
            </Text>
            <button
              type="button"
              onClick={() => {
                setIsOpen(true);
                refocus();
              }}
              className={`mt-3 ${SECOND_BUTTON}`}
            >
              {t("en", "checkups.sensitiveOpen")}
            </button>
          </div>
        </Card>
      </li>
    );
  }

  return (
    <li>
      <Card>
        <div ref={area}>
          {head}
          {about ? (
            <Text emphasis="secondary" className="mt-1">
              {about}
            </Text>
          ) : null}
          <div className="mt-2">
            {timesInWords(checkup, locale).map((line) => (
              <Text key={line}>{line}</Text>
            ))}
            {missing.map((one) => (
              <Text key={one.fact}>{missingInWords(one)}</Text>
            ))}
          </div>

          {form === "done" ? <DoneForm {...formProps} /> : null}
          {form === "next" ? <NextForm {...formProps} /> : null}
          {form ? null : (
            <div className="mt-3 flex flex-wrap gap-3">
              {isAsked ? (
                <Link href="/me/health" className={SECOND_LINK}>
                  {t("en", "checkups.answerNow")}
                </Link>
              ) : null}
              {status === "not_applicable" ? null : (
                <button
                  type="button"
                  aria-label={t("en", "checkups.done.openFor", { name })}
                  onClick={() => open("done")}
                  className={SECOND_BUTTON}
                >
                  {t("en", "checkups.done.open")}
                </button>
              )}
            </div>
          )}

          {sources.length > 0 ? <Why {...{ checkup, name }} /> : null}
          <details className="mt-1 text-sm">
            <summary className="min-h-11 cursor-pointer py-3 underline">
              {t("en", "checkups.more")}
              <span className="sr-only">: {name}</span>
            </summary>
            <Dates {...{ checkup, onChanged }} />
            <div className="mt-2 flex flex-wrap items-start gap-3">
              <button
                type="button"
                disabled={form !== null}
                aria-label={t("en", "checkups.change.openFor", { name })}
                onClick={() => open("next")}
                className={SECOND_BUTTON}
              >
                {t("en", "checkups.change.open")}
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={t("en", isHidden ? "checkups.showItFor" : "checkups.hideItFor", {
                  name,
                })}
                onClick={() => void onHide()}
                className={SECOND_BUTTON}
              >
                {t("en", isHidden ? "checkups.showIt" : "checkups.hideIt")}
              </button>
              {checkup.section === "own" ? (
                <AskFirst
                  open={t("en", "checkups.delete.open")}
                  label={t("en", "checkups.delete.openFor", { name })}
                  title={t("en", "checkups.delete.title")}
                  yes={t("en", "checkups.delete.open")}
                  no={t("en", "checkups.delete.no")}
                  failed={t("en", "form.failed")}
                  onYes={async () =>
                    onChanged(await api.deleteCheckup(checkup.id), "checkups.delete.done")
                  }
                >
                  <Text>{t("en", "checkups.delete.body")}</Text>
                </AskFirst>
              ) : null}
            </div>
            {error ? (
              <Text role="alert" emphasis="error" className="mt-2">
                {error}
              </Text>
            ) : null}
          </details>
        </div>
      </Card>
    </li>
  );
}

/** The answers that match the rule, how often, and where the rule is from. */
function Why({ checkup, name }: { checkup: Checkup; name: string }) {
  const every = everyInWords(checkup.every, checkup.tests.length > 0);
  return (
    <>
      <div className="mt-3 text-sm">
        {checkup.sources.map(({ organization, url, date }) => (
          <p key={url}>
            <a
              // The address is one of ours, and always starts with it.
              href={`https://${url.replace("https://", "")}`}
              target="_blank"
              rel="noreferrer"
              className="inline-block min-h-11 py-3 underline"
            >
              {t("en", "checkups.source", { organization, year: date.slice(0, 4) })}
              <span className="sr-only">: {name}</span>
            </a>
          </p>
        ))}
        {checkup.isReviewed ? null : (
          <Text emphasis="secondary">{t("en", "checkups.notReviewed")}</Text>
        )}
      </div>
      <details className="mt-1 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 underline">
          {t("en", "checkups.why")}
          <span className="sr-only">: {name}</span>
        </summary>
        <ul className="list-disc space-y-1 pl-5">
          {checkup.reasons.map((reason) => (
            <li key={reason.fact}>{reasonInWords(reason)}</li>
          ))}
          {checkup.missing.map((one) => (
            <li key={one.fact}>{missingInWords(one)}</li>
          ))}
          {every ? <li>{every}</li> : null}
        </ul>
      </details>
    </>
  );
}

function Dates({ checkup, onChanged }: { checkup: Checkup; onChanged: OnChanged }) {
  const { locale } = useDates();
  if (checkup.done.length === 0) return null;
  return (
    <>
      <p className="font-medium">{t("en", "checkups.done.all")}</p>
      <ul className="mt-2 flex flex-col gap-2">
        {checkup.done.map(({ id, on, test }) => {
          const date = dateInWords(locale, on);
          return (
            <li key={id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {date}
                {test ? `, ${t("en", `checkups.test.${test}`)}` : null}
              </span>
              <AskFirst
                open={t("en", "checkups.done.remove")}
                label={t("en", "checkups.done.removeFor", { date, name: nameOf(checkup) })}
                title={t("en", "checkups.done.removeTitle")}
                yes={t("en", "checkups.done.remove")}
                no={t("en", "checkups.delete.no")}
                failed={t("en", "form.failed")}
                onYes={async () =>
                  onChanged(await api.deleteCheckupDate(id), "checkups.done.removed")
                }
              >
                <Text>{date}</Text>
              </AskFirst>
            </li>
          );
        })}
      </ul>
    </>
  );
}
