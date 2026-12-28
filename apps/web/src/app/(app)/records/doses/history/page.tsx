import { t } from "@familia/copy";

import { PastPage } from "@/lib/doses/past-page";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "doses.past.title") };

export default function Page() {
  return <PastPage />;
}
