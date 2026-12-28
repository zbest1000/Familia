import { APP_NAME, t } from "@familia/copy";

import type { Metadata } from "next";
import type { ReactNode } from "react";

// Never the family's name: a title is in the history, and on the screen for everyone.
export const metadata: Metadata = {
  // The pages inside need the template of the first layout once more.
  title: { default: t("en", "family.one.title"), template: `%s · ${APP_NAME}` },
};

export default function TitledLayout({ children }: { children: ReactNode }) {
  return children;
}
