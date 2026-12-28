"use client";

import { t } from "@familia/copy";
import { createContext, useContext, type ReactNode } from "react";

const OnlyTesters = createContext(false);

/** Around every page. `only` is the server's TESTERS_ONLY, read for each request. */
export function ForTesters({ only, children }: { only: boolean; children: ReactNode }) {
  return (
    <OnlyTesters value={only}>
      <TestersBanner />
      {children}
    </OnlyTesters>
  );
}

/**
 * Says who the site is for while only testers use it. Ordinary text above the page: it
 * moves the page down and covers nothing, and a screen reader reads it once, as the first
 * thing. Not a live region, which would interrupt.
 */
export function TestersBanner() {
  if (!useContext(OnlyTesters)) return null;
  return (
    <aside className="border-b border-ink-200 bg-ink-100 px-4 py-2 text-center text-sm font-medium">
      {t("en", "testers.banner")}
    </aside>
  );
}

/** Whether only testers use the site. What no doctor has reviewed is shown only then. */
export const useOnlyTesters = () => useContext(OnlyTesters);
