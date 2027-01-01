import { t } from "@familia/copy";

import { familyOn } from "@/lib/family";
import { RequireSession } from "@/lib/session";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "teen.wait.title") };

/** Where someone from 13 to 17 waits for a guardian, at sign-up or once the last one ended it. */
export default function WaitForGuardianLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession familyEnabled={familyOn()} setup>
      {children}
    </RequireSession>
  );
}
