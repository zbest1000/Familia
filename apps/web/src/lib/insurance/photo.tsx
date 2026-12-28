"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { TestersBanner } from "@/lib/testers";

import type { PlanSide } from "@familia/domain";

/** One side of the card. Pressed, it fills the screen, to hold it out to someone. */
export function CardPhoto({ planId, side }: { planId: string; side: PlanSide }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const name = t("en", `insurance.photo.${side}`);

  useEffect(() => {
    let isOver = false;
    let url: string | null = null;
    void api.insurancePhoto(planId, side).then(
      (blob) => {
        if (isOver) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      },
      () => {
        if (!isOver) setFailed(true);
      },
    );
    return () => {
      isOver = true;
      // Only the memory of this page has it, and only as long as it is shown.
      if (url) URL.revokeObjectURL(url);
    };
  }, [planId, side, turn]);

  const retry = useCallback(() => {
    setFailed(false);
    setSrc(null);
    setTurn((n) => n + 1);
  }, []);

  if (failed) {
    return (
      <div role="alert">
        <Text emphasis="secondary">
          {t("en", "insurance.said", { label: name, value: t("en", "insurance.photo.failed") })}
        </Text>
        <button type="button" onClick={retry} className={`mt-2 ${SECOND_BUTTON}`}>
          {t("en", "page.tryAgain")}
        </button>
      </div>
    );
  }
  if (!src) return <Text emphasis="secondary">{t("en", "insurance.photo.loading")}</Text>;
  /* eslint-disable @next/next/no-img-element -- from memory: nothing can make it smaller */
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="block min-h-11 w-full rounded-2xl"
      >
        <span className="mb-1 block text-left text-sm font-medium">{name}</span>
        <img
          src={src}
          alt=""
          onError={() => setFailed(true)}
          className="max-h-96 min-h-11 w-full rounded-2xl border border-ink-200 object-contain"
        />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        className="m-0 h-full max-h-none w-full max-w-none bg-white p-0 text-inherit"
      >
        <TestersBanner />
        <div className="flex min-h-full flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Heading level={2} id={title} className="!text-xl">
              {name}
            </Heading>
            <button type="button" onClick={() => dialog.current?.close()} className={SECOND_BUTTON}>
              {t("en", "insurance.card.close")}
            </button>
          </div>
          <img src={src} alt={name} className="max-h-[75vh] w-full object-contain" />
          <Text emphasis="secondary" className="text-sm landscape:hidden">
            {t("en", "insurance.card.turn")}
          </Text>
        </div>
      </dialog>
    </>
  );
  /* eslint-enable @next/next/no-img-element */
}
