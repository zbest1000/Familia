import { t } from "@familia/copy";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "teen.confirm.title") };

export default function TitledLayout({ children }: { children: ReactNode }) {
  return children;
}
