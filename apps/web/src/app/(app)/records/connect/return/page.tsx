import { t } from "@familia/copy";

import { ConnectReturn } from "@/lib/connect/return";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "connect.return.title") };

export default function Page() {
  return <ConnectReturn />;
}
