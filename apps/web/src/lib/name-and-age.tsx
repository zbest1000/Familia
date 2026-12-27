"use client";

import { LEGAL, t } from "@familia/copy";
import { Card, Text } from "@familia/ui-web";
import Link from "next/link";
import { useState } from "react";
import { flushSync } from "react-dom";

import type { FamilyAgreement } from "@familia/sdk";

const { title, version } = LEGAL.family_name_age;
const BOX = "agree-family_name_age";

/**
 * The box for showing a name and age to a family. It is asked for each family, because each
 * has other people in it. `summary` says who sees what. Put it in `Settled`.
 */
export function useNameAndAge(summary: string) {
  const [ticked, setTicked] = useState(false);
  const [isMissing, setIsMissing] = useState(false);

  /** The version they agreed to. Null if the box is empty, and then it says so. */
  function agreed(): FamilyAgreement | null {
    if (ticked) return { family_name_age: version };
    flushSync(() => setIsMissing(true));
    document.getElementById(BOX)?.focus();
    return null;
  }

  const box = (
    <Card className="flex flex-col gap-2">
      <Text className="text-sm">{summary}</Text>
      <label htmlFor={BOX} className="flex min-h-11 items-start gap-3 py-2 text-sm font-medium">
        <input
          id={BOX}
          type="checkbox"
          checked={ticked}
          onChange={(e) => {
            setTicked(e.target.checked);
            setIsMissing(false);
          }}
          aria-invalid={isMissing ? true : undefined}
          aria-describedby={isMissing ? `${BOX}-problem` : undefined}
          className="mt-0.5 h-5 w-5 shrink-0"
        />
        <span>{t("en", "family.agree")}</span>
      </label>
      {isMissing ? (
        <Text id={`${BOX}-problem`} role="alert" emphasis="error" className="text-sm">
          {t("en", "family.agree.missing")}
        </Text>
      ) : null}
      <Link
        href={`/legal/family_name_age?version=${version}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center self-start text-sm underline"
      >
        {t("en", "agree.read", { title })}
      </Link>
    </Card>
  );

  return { agreed, box };
}
