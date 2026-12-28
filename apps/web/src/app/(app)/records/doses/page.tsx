import { t } from "@familia/copy";

import { TodayPage } from "@/lib/doses/today-page";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "doses.title") };

export default function Page() {
  return <TodayPage />;
}
