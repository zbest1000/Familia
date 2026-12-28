import { t } from "@familia/copy";
import { testersOnly } from "@familia/domain";

import { PregnancyCheckInPage } from "@/lib/pregnancy/check-in-page";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "pregnancy.checkIn.title") };

export default function WeeksCheckInPage() {
  return <PregnancyCheckInPage testers={testersOnly(process.env.TESTERS_ONLY)} />;
}
