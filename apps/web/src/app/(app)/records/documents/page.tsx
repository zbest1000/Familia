import { t } from "@familia/copy";

import { DocumentList } from "@/lib/document-list";

import type { Metadata } from "next";

export const metadata: Metadata = { title: t("en", "nav.documents") };

export default function Page() {
  return <DocumentList />;
}
