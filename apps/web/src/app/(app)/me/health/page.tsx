"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useId, useState } from "react";

import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { entryInWords } from "@/lib/health/relatives";
import { ScreenForm } from "@/lib/health/screen-form";
import { OnlyYou } from "@/lib/health/set-up-screen";
import { basicsRows, cancerRows, type Row, smokingRows, statementRow } from "@/lib/health/summary";
import {
  ANSWERED_BY_RECORDS,
  type AnsweringKind,
  isTheirs,
  useHealth,
} from "@/lib/health/use-health";
import { countAnswered, HEALTH_SCREENS, screenOf } from "@/lib/health-screens";
import { label, listPage } from "@/lib/records/kinds";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";

/** All that the seven screens ask, to answer, change or take back at any time. */
export default function MyHealthPage() {
  const { profile, all } = useHealth();
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "health.title")}</Heading>
      <Text className="mt-2">
        {t("en", "health.intro", { count: countAnswered(profile, all) })}
      </Text>
      <OnlyYou />
      <div className="mt-6 flex flex-col gap-4">
        {HEALTH_SCREENS.map(({ title }, i) => (
          <Part key={title} number={i + 1} />
        ))}
      </div>
    </main>
  );
}

type Shows = "answers" | "form" | "nothing";

function Part({ number }: { number: number }) {
  const { profile, all } = useHealth();
  const { title, why, answered, sensitive = false, statement } = screenOf(number);
  const [shows, setShows] = useState<Shows>(sensitive ? "nothing" : "answers");
  const [isSaved, setIsSaved] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const id = useId();
  const name = t("en", title);

  function show(what: Shows, saved = false) {
    setShows(what);
    setIsSaved(saved);
    refocus();
  }
  /** Its name says what it is about: there are seven of each on the page. */
  const button = (text: string, onClick: () => void, focus = false) => (
    <button
      type="button"
      data-focus={focus || undefined}
      aria-label={`${text}: ${name}`}
      onClick={onClick}
      className={SECOND_BUTTON}
    >
      {text}
    </button>
  );
  const hasEnded = statement !== undefined && profile.endedAnswers.includes(statement);

  return (
    <section aria-labelledby={id}>
      <Card>
        <div ref={area}>
          <Heading level={2} id={id} className="!text-xl">
            {name}
          </Heading>
          {shows === "nothing" ? (
            <>
              {/* The same whether they answered or not. */}
              <Text emphasis="secondary" className="mb-3 mt-1 text-sm">
                {t("en", hasEnded ? "health.endedHidden" : "health.hidden")}
              </Text>
              {button(t("en", "health.show"), () => show("answers"), true)}
            </>
          ) : shows === "form" ? (
            <>
              <Text
                emphasis="secondary"
                data-focus
                tabIndex={-1}
                className="mt-1 text-sm outline-none"
              >
                {t("en", why)}
              </Text>
              <ScreenForm
                number={number}
                page="/me/health"
                onSubmit={({ save }) => save(() => show("answers", true))}
              >
                {({ busy, forget }) => (
                  <div className="flex flex-col gap-3">
                    <button type="submit" disabled={busy} className={MAIN_BUTTON}>
                      {t("en", busy ? "form.saving" : "action.save")}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        forget();
                        show("answers");
                      }}
                      className={SECOND_BUTTON}
                    >
                      {t("en", "action.cancel")}
                    </button>
                  </div>
                )}
              </ScreenForm>
            </>
          ) : (
            <>
              <Said className="mt-1">{isSaved ? t("en", "state.saved") : null}</Said>
              <Answers number={number} />
              <div className="mt-3 flex flex-wrap gap-3">
                {button(
                  t("en", answered(profile, all) ? "health.change" : "health.answer"),
                  () => show("form"),
                  !isSaved,
                )}
                {sensitive ? button(t("en", "health.hide"), () => show("nothing")) : null}
              </div>
              {hasEnded ? (
                <Text className="mt-2 text-sm">{t("en", "health.endedOpen")}</Text>
              ) : null}
            </>
          )}
        </div>
      </Card>
    </section>
  );
}

function Answers({ number }: { number: number }) {
  const { profile, records, all } = useHealth();
  const dates = useDates();
  const { answers, familyHistory } = profile;
  const { statement } = screenOf(number);

  const kind: AnsweringKind | undefined = ANSWERED_BY_RECORDS[number - 2];
  if (kind && statement) {
    // eslint-disable-next-line security/detect-object-injection -- one of three names
    const [count, isPast] = [records[kind].length, all[kind].some(isTheirs)];
    return (
      <>
        {count > 0 ? (
          <Text className="mt-2 text-sm">{t("en", `home.${kind}`, { count })}</Text>
        ) : isPast && !(statement in answers) ? (
          <Text className="mt-2 text-sm">{t("en", "health.records.onlyPast")}</Text>
        ) : (
          <Rows rows={[statementRow(statement, `health.${kind}.question`, answers, dates)]} />
        )}
        <Link href={listPage(kind)} className="inline-flex min-h-11 items-center text-sm underline">
          {t("en", label(kind, "all"))}
        </Link>
      </>
    );
  }
  if (number === 7) {
    const question = familyHistory.length > 0 ? "others" : "question";
    return (
      <>
        {familyHistory.length > 0 ? (
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {familyHistory.map((entry) => {
              const { name, age } = entryInWords(entry);
              return (
                <li key={entry.id}>
                  <p className="font-medium">{name}</p>
                  {age ? <p>{age}</p> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        <Rows
          rows={[statementRow("familyHistoryNone", `health.relatives.${question}`, answers, dates)]}
        />
      </>
    );
  }
  const rowsOf = number === 1 ? basicsRows : number === 5 ? smokingRows : cancerRows;
  return <Rows rows={rowsOf(answers, dates)} />;
}

function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="mt-2 flex flex-col gap-3 text-sm">
      {rows.map(({ label: question, value, about }) => (
        <div key={question}>
          <dt className="text-zinc-600">{t("en", question)}</dt>
          <dd className="font-medium [overflow-wrap:anywhere]">
            {value ?? t("en", "health.notAnswered")}
          </dd>
          {about ? <dd className="text-zinc-600">{about}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
