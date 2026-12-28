import { t } from "@familia/copy";

import { MeasurementList } from "@/lib/measurements/list";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "measurements.title") };

export default function Page() {
  return <MeasurementList />;
}
