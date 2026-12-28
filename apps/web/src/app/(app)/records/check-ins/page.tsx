import { t } from "@familia/copy";

import { CheckInsPage } from "@/lib/check-ins/list-page";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "journal.title") };

export default function Page() {
  return <CheckInsPage />;
}
