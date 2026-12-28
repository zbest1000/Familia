import { t } from "@familia/copy";
import { notFound } from "next/navigation";

import { SetPage } from "@/lib/doses/set-page";
import { isId } from "@/lib/records/kinds";

import type { Metadata } from "next";

// Never the name of the medication: others can see the tab.
export const metadata: Metadata = { title: t("en", "doses.set.title") };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isId(id)) notFound();
  return <SetPage id={id} />;
}
