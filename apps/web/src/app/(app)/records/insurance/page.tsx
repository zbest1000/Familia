import { t } from "@familia/copy";

import { PlanList } from "@/lib/insurance/plan-list";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "insurance.title") };

export default function Page() {
  return <PlanList />;
}
