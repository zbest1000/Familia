import { t } from "@familia/copy";
import { notFound } from "next/navigation";

import { DocumentPage } from "@/lib/document-page";
import { isId } from "@/lib/records/kinds";

import type { Metadata } from "next";

// Never the document's own title: others can see the tab.
export const metadata: Metadata = { title: t("en", "vault.oneTitle") };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isId(id)) notFound();
  return <DocumentPage id={id} />;
}
