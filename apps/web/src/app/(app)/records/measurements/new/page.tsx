import { t } from "@familia/copy";

import { NewMeasurement } from "@/lib/measurements/measurement-form";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "measurements.add") };

export default function Page() {
  return <NewMeasurement />;
}
