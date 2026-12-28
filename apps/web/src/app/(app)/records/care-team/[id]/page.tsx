import { t } from "@familia/copy";
import { notFound } from "next/navigation";

import { MemberPage } from "@/lib/care-team/member";
import { isId } from "@/lib/records/kinds";

import type { Metadata } from "next";

// Never the name: others can see the tab.
export const metadata: Metadata = { title: t("en", "careTeam.one") };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isId(id)) notFound();
  return <MemberPage id={id} />;
}
