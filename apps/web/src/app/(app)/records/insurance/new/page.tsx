import { t } from "@familia/copy";

import { NewPlan } from "@/lib/insurance/plan-form";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "insurance.add") };

export default function Page() {
  return <NewPlan />;
}
