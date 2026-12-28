import { t } from "@familia/copy";
import { notFound } from "next/navigation";

import { CardPage } from "@/lib/insurance/card-page";
import { isId } from "@/lib/records/kinds";

import type { Metadata } from "next";

// Never the name of the insurer: others can see the tab.
export const metadata: Metadata = { title: t("en", "insurance.card") };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isId(id)) notFound();
  return <CardPage id={id} />;
}
