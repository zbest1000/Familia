import { t } from "@familia/copy";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "checkups.title") };

export default function CheckupsLayout({ children }: { children: ReactNode }) {
  return children;
}
