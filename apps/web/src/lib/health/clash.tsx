"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { useId, useRef } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { clashId } from "@/lib/health/form";
import { rowsOfAnswer } from "@/lib/health/summary";
import { useHealth } from "@/lib/health/use-health";

import type { FieldProblem } from "@/lib/field";
import type { AnswerKey } from "@familia/domain";

/**
 * Beside an answer that was changed here, and that another tab or device has saved since: what
 * is saved now, and which of the two they want.
 */
export function Clash({
  of: key,
  problem,
  onChoose,
}: {
  of: AnswerKey;
  problem: FieldProblem | null;
  onChoose: (which: "mine" | "saved") => void;
}) {
  const { profile } = useHealth();
  const dates = useDates();
  const area = useRef<HTMLDivElement>(null);
  const id = useId();
  const rows = rowsOfAnswer(key, profile.answers, dates).filter(({ value }) => value !== null);
  const isOne = rows.length < 2;
  const wrong = problem?.id === clashId(key) ? problem : null;

  function choose(which: "mine" | "saved") {
    // This goes away, and the keyboard goes on from the question above it.
    const next = area.current?.previousElementSibling?.querySelector("input");
    onChoose(which);
    next?.focus();
  }

  return (
    <div
      ref={area}
      role="group"
      aria-labelledby={id}
      className="-mt-4 border-l-4 border-zinc-900 pl-3"
    >
      <Text id={id} className="text-sm [overflow-wrap:anywhere]">
        {!isOne
          ? t("en", "health.savedNow.these")
          : rows[0]?.value
            ? t("en", "health.savedNow", { value: rows[0].value })
            : t("en", "health.savedNow.nothing")}
      </Text>
      {isOne ? null : (
        <ul className="mt-1 list-disc pl-5 text-sm">
          {rows.map(({ label, value }) => (
            <li key={label} className="[overflow-wrap:anywhere]">
              {t("en", label)} {value}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap gap-3">
        {(["mine", "saved"] as const).map((which) => (
          <button
            key={which}
            type="button"
            id={which === "mine" ? clashId(key) : undefined}
            aria-describedby={wrong && which === "mine" ? `${id}-problem` : undefined}
            onClick={() => choose(which)}
            className={`${SECOND_BUTTON} bg-white`}
          >
            {t("en", which === "mine" ? "form.clash.mine" : "form.clash.theirs")}
          </button>
        ))}
      </div>
      {wrong ? (
        <Text id={`${id}-problem`} role="alert" emphasis="error" className="mt-1 text-sm">
          {wrong.message}
        </Text>
      ) : null}
    </div>
  );
}
