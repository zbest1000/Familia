import { t } from "@familia/copy";

import type { Metadata } from "next";
import type { ReactNode } from "react";

// Never the family's name: a title is in the history, and on the screen for everyone.
export const metadata: Metadata = { title: t("en", "family.one.title") };

export default function TitledLayout({ children }: { children: ReactNode }) {
  return children;
}
