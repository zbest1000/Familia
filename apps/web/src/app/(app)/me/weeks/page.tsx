import { t } from "@familia/copy";
import { testersOnly } from "@familia/domain";

import { PregnancyPage } from "@/lib/pregnancy/page";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "pregnancy.title") };

/** TESTERS_ONLY is read for each request, as in the root layout. */
export default function WeeksPage() {
  return <PregnancyPage testers={testersOnly(process.env.TESTERS_ONLY)} />;
}
