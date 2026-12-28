import { t } from "@familia/copy";

import { CheckOne } from "@/lib/connect/check-one";
import { recordOf } from "@/lib/records/page";

import type { Metadata } from "next";

/** Not what it is: others can see the tab. */
export const metadata: Metadata = { title: t("en", "connect.one.title") };

export default async function Page(props: { params: Promise<{ kind: string; id: string }> }) {
  return <CheckOne {...await recordOf(props)} />;
}
