"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { whyNotSaved } from "@/lib/why-failed";

import { CHIP, chipLook } from "./chips";
import { noonOf } from "./words";

import type { PregnancyCheckIn } from "@familia/domain";

/** More would make the page very long. The rest comes with one tap. */
const SHOWN_AT_FIRST = 7;

/** The answers of one day, in words. */
function answersOf({ feeling, pains, pain, movement }: PregnancyCheckIn): string[] {
  return [
    feeling &&
      t("en", "pregnancy.checkIns.feeling", { answer: t("en", `pregnancy.feeling.${feeling}`) }),
    pains.length > 0 &&
      t("en", "pregnancy.checkIns.pains", {
        answer: pains.map((one) => t("en", `pregnancy.pains.${one}`)).join(", "),
      }),
    // 0 is an answer.
    pain !== null && t("en", "pregnancy.checkIns.pain", { answer: pain }),
    movement &&
      t("en", "pregnancy.checkIns.movement", {
        answer: t("en", `pregnancy.movement.${movement}`),
      }),
  ].filter((line) => typeof line === "string");
}

export function CheckIns({ pregnancyId }: { pregnancyId: string }) {
  const [all, setAll] = useState<PregnancyCheckIn[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [onlyMarked, setOnlyMarked] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- it has a `key` where it is used
  }, []);

  async function load() {
    setFailed(false);
    try {
      setAll(await api.listPregnancyCheckIns(pregnancyId));
    } catch {
      setFailed(true);
    }
  }

  if (failed) {
    return (
      <LoadFailed message={t("en", "pregnancy.checkIns.loadFailed")} onRetry={() => void load()} />
    );
  }
  if (!all) return <Text role="status">{t("en", "state.loading")}</Text>;

  const wanted = onlyMarked ? all.filter(({ tellDoctor }) => tellDoctor) : all;
  const shown = showAll ? wanted : wanted.slice(0, SHOWN_AT_FIRST);
  return (
    <div ref={area}>
      {all.length === 0 ? (
        <Text emphasis="secondary">{t("en", "pregnancy.checkIns.none")}</Text>
      ) : (
        <button
          type="button"
          aria-pressed={onlyMarked}
          onClick={() => setOnlyMarked(!onlyMarked)}
          className={`${CHIP} ${chipLook(onlyMarked)}`}
        >
          {t("en", "pregnancy.checkIns.onlyMarked")}
        </button>
      )}
      <Said>{said}</Said>
      {onlyMarked && wanted.length === 0 ? (
        <Text role="status" emphasis="secondary" className="mt-3">
          {t("en", "pregnancy.checkIns.noneMarked")}
        </Text>
      ) : null}
      <ul className="mt-3 space-y-3">
        {shown.map((checkIn) => (
          <li key={checkIn.id}>
            <OneDay
              pregnancyId={pregnancyId}
              checkIn={checkIn}
              onChange={(next) => setAll(all.map((other) => (other.id === next.id ? next : other)))}
              onDeleted={() => {
                setAll(all.filter(({ id }) => id !== checkIn.id));
                setSaid(t("en", "pregnancy.checkIns.deleted"));
                refocus();
              }}
            />
          </li>
        ))}
      </ul>
      {shown.length < wanted.length ? (
        <button type="button" onClick={() => setShowAll(true)} className={`mt-3 ${SECOND_BUTTON}`}>
          {t("en", "pregnancy.checkIns.all", { count: wanted.length })}
        </button>
      ) : null}
    </div>
  );
}

function OneDay({
  pregnancyId,
  checkIn,
  onChange,
  onDeleted,
}: {
  pregnancyId: string;
  checkIn: PregnancyCheckIn;
  onChange: (next: PregnancyCheckIn) => void;
  onDeleted: () => void;
}) {
  const { day } = useDates();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { refocus } = useRefocus<HTMLElement>();
  const date = day(noonOf(checkIn.day));
  const { id, tellDoctor, note } = checkIn;

  async function onMark() {
    const opener = document.activeElement;
    setBusy(true);
    setError(null);
    try {
      onChange(await api.markPregnancyCheckIn(pregnancyId, id, !tellDoctor));
    } catch (err) {
      setError(whyNotSaved(err, t("en", "pregnancy.checkIns.markFailed")));
    }
    setBusy(false);
    refocus(opener);
  }

  return (
    <Card>
      <Heading level={3} className="!text-base">
        {date}
      </Heading>
      {answersOf(checkIn).map((line) => (
        <Text key={line}>{line}</Text>
      ))}
      {note ? <Text className="mt-1 whitespace-pre-wrap break-words">{note}</Text> : null}
      <div className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          aria-pressed={tellDoctor}
          aria-label={t("en", "pregnancy.checkIns.markOf", { date })}
          disabled={busy}
          onClick={() => void onMark()}
          className={`${CHIP} ${chipLook(tellDoctor)}`}
        >
          {t("en", "pregnancy.checkIns.mark")}
        </button>
        <AskFirst
          open={t("en", "pregnancy.checkIns.delete")}
          label={t("en", "pregnancy.checkIns.deleteOf", { date })}
          title={t("en", "pregnancy.checkIns.deleteTitle")}
          yes={t("en", "pregnancy.checkIns.delete")}
          no={t("en", "pregnancy.checkIns.keep")}
          failed={t("en", "pregnancy.deleteFailed")}
          onYes={async () => {
            await api.deletePregnancyCheckIn(pregnancyId, id);
            onDeleted();
          }}
        >
          <Text>{t("en", "pregnancy.checkIns.deleteAbout")}</Text>
        </AskFirst>
      </div>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-2 text-sm">
          {error}
        </Text>
      ) : null}
    </Card>
  );
}
