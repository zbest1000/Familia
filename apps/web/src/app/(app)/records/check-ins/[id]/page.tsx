import { t } from "@familia/copy";
import { notFound } from "next/navigation";

import { CheckInPage } from "@/lib/check-ins/one-page";
import { isId } from "@/lib/records/kinds";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "journal.one") };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isId(id)) notFound();
  return <CheckInPage id={id} />;
}
