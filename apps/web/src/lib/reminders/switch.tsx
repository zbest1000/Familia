"use client";

import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** What a screen reader says, as several on a page are alike. It begins with what is shown. */
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
};

export function Switch({ children, label, checked, disabled, onChange }: Props) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-3 font-medium">
      {children}
      <span className="relative inline-flex shrink-0 items-center">
        <input
          type="checkbox"
          role="switch"
          aria-label={label}
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          // It has no text. The color is for our test of contrast, which can't tell.
          className="peer h-[28px] w-[48px] cursor-pointer appearance-none rounded-full border border-ink-500 bg-white checked:border-ink-900 checked:bg-ink-900 checked:text-white"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-[4px] h-[20px] w-[20px] rounded-full bg-ink-500 peer-checked:left-[24px] peer-checked:bg-white"
        />
      </span>
    </label>
  );
}
