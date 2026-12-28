import { t } from "@familia/copy";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "emergency.edit.title") };

export default function TitledLayout({ children }: { children: ReactNode }) {
  return children;
}
