"use client";

import { type CopyKey, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { useSend } from "@/lib/checkups/use-send";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";

import type { Checkups, SexualHealthChanges } from "@familia/domain";
import type { ReactNode } from "react";

const ANSWERS: { value: boolean | null; label: CopyKey }[] = [
  { value: true, label: "checkups.sexual.yes" },
  { value: false, label: "checkups.sexual.no" },
  { value: null, label: "checkups.sexual.skip" },
];

/**
 * Nothing of it is there until the person asks for it. The questions come only with the
 * suggestions, which are the only thing that needs them.
 */
export function SexualHealth({
  all,
  onChanged,
  children,
}: {
  all: Checkups;
  onChanged: (all: Checkups) => void;
  children: ReactNode;
}) {
  const { busy, error, send } = useSend("checkup:choices");
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();
  const { isOn, isSexuallyActive, hasHigherChance } = all.sexualHealth;

  async function choose(changes: SexualHealthChanges, text: CopyKey) {
    const opener = document.activeElement;
    setSaid(null);
    const checkups = await send(() => api.chooseCheckups(changes));
    if (!checkups) return refocus(opener);
    onChanged(checkups);
    setSaid(t("en", text));
    refocus();
  }
  const question = (
    name: "isSexuallyActive" | "hasHigherChance",
    title: CopyKey,
    answer: boolean | null,
    hint?: CopyKey,
  ) => (
    <fieldset disabled={busy} className="min-w-0">
      <legend className="font-medium">{t("en", title)}</legend>
      {hint ? (
        <Text emphasis="secondary" className="text-sm">
          {t("en", hint)}
        </Text>
      ) : null}
      {/* No radio buttons: the arrow keys would save each answer on the way. */}
      <div className="mt-2 flex flex-wrap gap-3">
        {ANSWERS.map(({ value, label }) => (
          <button
            key={label}
            type="button"
            aria-pressed={answer === value}
            onClick={() => void choose({ [name]: value }, "checkups.sexual.saved")}
            className={`${SECOND_BUTTON} aria-pressed:border-ink-900 aria-pressed:bg-ink-100`}
          >
            {t("en", label)}
          </button>
        ))}
      </div>
    </fieldset>
  );

  return (
    <section ref={area} aria-labelledby="sexual-health" className="mt-10">
      <Heading level={2} id="sexual-health" className="!text-xl">
        {t("en", "checkups.sexual.title")}
      </Heading>
      <Said className="mt-2">{said}</Said>
      <Card className="mt-3 flex flex-col items-start gap-4">
        {isOn ? (
          <>
            {all.suggestions === "shown" ? (
              <>
                {question("isSexuallyActive", "checkups.sexual.active", isSexuallyActive)}
                {question(
                  "hasHigherChance",
                  "checkups.sexual.chance",
                  hasHigherChance,
                  "checkups.sexual.chanceHint",
                )}
              </>
            ) : null}
            <Text emphasis="secondary" className="text-sm">
              {t("en", "checkups.sexual.offHint")}
            </Text>
          </>
        ) : (
          <Text>{t("en", "checkups.sexual.offer")}</Text>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void choose({ isOn: !isOn }, isOn ? "checkups.sexual.isOff" : "checkups.sexual.isOn")
          }
          className={SECOND_BUTTON}
        >
          {t("en", isOn ? "checkups.sexual.turnOff" : "checkups.sexual.turnOn")}
        </button>
        {error ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {error}
          </Text>
        ) : null}
      </Card>
      {isOn ? children : null}
    </section>
  );
}
