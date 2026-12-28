import { t } from "@familia/copy";

import type { Metadata } from "next";
import type { ReactNode } from "react";

/** Says little, because tabs and the browser's history show it. */
export const metadata: Metadata = { title: t("en", "cycle.past.tab") };

export default function TitledLayout({ children }: { children: ReactNode }) {
  return children;
}
