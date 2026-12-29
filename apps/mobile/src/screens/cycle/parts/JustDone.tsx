import { useContext, useMemo, type ReactNode } from "react";

import { Around } from "../../../ui/page";

import type { usePage } from "./use-page";

/**
 * Put it around a `Screen` that uses `usePage`. The page has one line for what was just done: what
 * was done here takes the place of what was done on the page before (`sayNext`). Or "December 20 is
 * saved." would still stand there after all entries were deleted.
 */
export function JustDone({
  page: { said, isNewer },
  children,
}: {
  page: ReturnType<typeof usePage>;
  children: ReactNode;
}) {
  const around = useContext(Around);
  const value = useMemo(() => (isNewer ? { ...around, said } : around), [around, said, isNewer]);
  return <Around value={value}>{children}</Around>;
}
