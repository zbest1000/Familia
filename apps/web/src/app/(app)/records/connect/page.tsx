import { t } from "@familia/copy";

import { Connections } from "@/lib/connect/connections";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "connect.title") };

export default function Page() {
  return <Connections />;
}
