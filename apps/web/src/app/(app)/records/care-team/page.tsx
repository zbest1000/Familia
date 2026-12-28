import { t } from "@familia/copy";

import { CareTeamList } from "@/lib/care-team/list";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "careTeam.title") };

export default function Page() {
  return <CareTeamList />;
}
