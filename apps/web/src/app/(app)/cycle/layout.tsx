import { APP_NAME, t } from "@familia/copy";

import type { Metadata } from "next";
import type { ReactNode } from "react";

/** Says little, because tabs and the browser's history show it. */
export const metadata: Metadata = {
  // The page inside needs the template of the first layout once more.
  title: { default: t("en", "cycle.tab"), template: `%s · ${APP_NAME}` },
};

export default function TitledLayout({ children }: { children: ReactNode }) {
  return children;
}
