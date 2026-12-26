"use client";

import { Text } from "@familia/ui-web";

/**
 * What was just done, or why not. It takes the focus when `refocus` (lib/refocus) is
 * called, because the form or button that had it is gone. So the keyboard goes on from
 * here, and a screen reader says it.
 */
export function Said({
  children,
  failed = false,
  className = "mt-4",
}: {
  children: string | null;
  failed?: boolean;
  className?: string;
}) {
  if (!children) return null;
  return (
    <Text
      role={failed ? "alert" : "status"}
      data-focus
      tabIndex={-1}
      emphasis={failed ? "error" : "primary"}
      className={`text-sm outline-none ${className}`}
    >
      {children}
    </Text>
  );
}
