import { t } from "@familia/copy";
import { notFound } from "next/navigation";

import { EditMeasurement } from "@/lib/measurements/measurement-form";
import { isId } from "@/lib/records/kinds";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "measurements.edit") };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isId(id)) notFound();
  return <EditMeasurement id={id} />;
}
