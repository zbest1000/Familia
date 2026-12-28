import { t } from "@familia/copy";

import { CheckList } from "@/lib/connect/check-list";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "connect.check.title") };

export default function Page() {
  return <CheckList />;
}
