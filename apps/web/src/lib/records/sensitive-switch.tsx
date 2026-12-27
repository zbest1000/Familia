"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { useId } from "react";

/**
 * Whether lists hide the name of a record or a document. `suggested`: the word list turned
 * it on. That is said where they can see it, and to a screen reader, because they did not.
 */
export function SensitiveSwitch({
  on,
  suggested,
  isFixed = false,
  onChange,
}: {
  on: boolean;
  suggested: boolean;
  /** Documents about mental health are always sensitive. */
  isFixed?: boolean;
  onChange: (on: boolean) => void;
}) {
  const about = useId();
  return (
    <div className="rounded-md border border-zinc-300 px-3 py-2">
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
        {t("en", "sensitive.label")}
        <span className="relative inline-flex shrink-0 items-center">
          <input
            type="checkbox"
            role="switch"
            aria-describedby={about}
            checked={on}
            disabled={isFixed}
            onChange={(e) => onChange(e.target.checked)}
            className="peer h-[28px] w-[48px] cursor-pointer appearance-none disabled:cursor-default rounded-full border border-zinc-500 bg-white checked:border-zinc-900 checked:bg-zinc-900"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-[4px] h-[20px] w-[20px] rounded-full bg-zinc-500 peer-checked:left-[24px] peer-checked:bg-white"
          />
        </span>
      </label>
      <Text id={about} emphasis="secondary" className="text-sm">
        {t("en", "sensitive.about")}
      </Text>
      {/* Always there, so that a screen reader says what comes into it. */}
      <Text role="status" className="text-sm">
        {isFixed ? t("en", "sensitive.always") : suggested ? t("en", "sensitive.suggested") : null}
      </Text>
    </div>
  );
}
