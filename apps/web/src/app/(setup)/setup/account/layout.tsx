import { t } from "@familia/copy";

import { familyOn } from "@/lib/family";
import { RequireSession } from "@/lib/session";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "progress.account") };

/** Where an account that is not ready is finished. */
export default function SetUpAccountLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession familyEnabled={familyOn()} setup>
      {children}
    </RequireSession>
  );
}
