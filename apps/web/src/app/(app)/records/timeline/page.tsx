import { t } from "@familia/copy";

import { Timeline } from "@/lib/timeline/timeline";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "timeline.title") };

export default function Page() {
  return <Timeline />;
}
