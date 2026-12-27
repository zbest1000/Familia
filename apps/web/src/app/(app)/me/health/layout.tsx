import { t } from "@familia/copy";

import { HealthAnswers } from "@/lib/health/use-health";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "health.title") };

export default function MyHealthLayout({ children }: { children: ReactNode }) {
  return <HealthAnswers>{children}</HealthAnswers>;
}
