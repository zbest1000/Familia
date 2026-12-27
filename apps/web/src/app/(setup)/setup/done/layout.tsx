import { t } from "@familia/copy";

import { familyOn } from "@/lib/family";
import { HealthAnswers } from "@/lib/health/use-health";
import { RequireSession } from "@/lib/session";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "health.done.title") };

export default function SetUpDoneLayout({ children }: { children: ReactNode }) {
  return (
    <RequireSession familyEnabled={familyOn()}>
      <HealthAnswers>{children}</HealthAnswers>
    </RequireSession>
  );
}
