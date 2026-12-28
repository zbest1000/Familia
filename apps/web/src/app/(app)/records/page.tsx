"use client";

import { type CopyKey, t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";

import { Folders } from "@/lib/folders";
import { label, listPage, RECORD_KINDS } from "@/lib/records/kinds";

export default function RecordsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.records")}</Heading>
      <Text emphasis="secondary" className="mt-1">
        {t("en", "records.intro")}
      </Text>
      <Folders
        className="mt-6"
        items={[
          ...RECORD_KINDS.map((kind) => ({
            kind,
            name: label(kind, "title"),
            note: t("en", `records.${kind}.about` as CopyKey),
            href: listPage(kind),
          })),
          {
            kind: "documents",
            name: "nav.documents",
            note: t("en", "records.documents.about"),
            href: "/records/documents",
          },
        ]}
      />
      <Link href="/packet" className="group mt-6 block rounded-xl bg-ink-900 p-4 text-white">
        <span className="block font-title text-xl font-semibold group-hover:underline">
          {t("en", "nav.packet")}
        </span>
        {t("en", "records.packet.about")}
      </Link>
    </main>
  );
}
