import { t } from "@familia/copy";

import { NewMember } from "@/lib/care-team/form";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "careTeam.add") };

export default function Page() {
  return <NewMember />;
}
