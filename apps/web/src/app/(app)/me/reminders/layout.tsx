import { t } from "@familia/copy";

import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: t("en", "reminders.title") };

export default function RemindersLayout({ children }: { children: ReactNode }) {
  return children;
}
