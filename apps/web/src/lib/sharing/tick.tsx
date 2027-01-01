"use client";

import { Text } from "@familia/ui-web";
import { type ReactNode, useId } from "react";

/** A box to tick, with its text as large as a finger. */
export function Tick({
  label,
  hint,
  on,
  onChange,
}: {
  label: ReactNode;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div>
      <label className="flex min-h-11 items-center gap-3 py-1">
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0"
          checked={on}
          aria-describedby={hint ? id : undefined}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      </label>
      {hint ? (
        <Text id={id} emphasis="secondary" className="-mt-1 pl-8 text-sm">
          {hint}
        </Text>
      ) : null}
    </div>
  );
}
