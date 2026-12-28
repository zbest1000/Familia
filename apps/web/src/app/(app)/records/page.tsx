"use client";

import { type CopyKey, t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";

import { CheckInsLink } from "@/lib/check-ins/link";
import { DosesLink } from "@/lib/doses/links";
import { LIST } from "@/lib/care-team/pages";
import { ConnectLink } from "@/lib/connect/links";
import { KindList } from "@/lib/record-looks";
import { label, listPage, RECORD_KINDS } from "@/lib/records/kinds";
import { TimelineLink } from "@/lib/timeline/link";

export default function RecordsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.records")}</Heading>
      <Text emphasis="secondary" className="mt-1">
        {t("en", "records.intro")}
      </Text>
      <div className="mt-6">
        <KindList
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
            {
              kind: "measurements",
              name: "measurements.title",
              note: t("en", "measurements.about"),
              href: "/records/measurements",
              kind: "careTeam",
              name: "careTeam.title",
              note: t("en", "careTeam.about"),
              href: LIST,
              kind: "insurance",
              name: "insurance.title",
              note: t("en", "insurance.about"),
              href: "/records/insurance",
            },
          ]}
        />
      </div>
      <CheckInsLink />
      <DosesLink />
      <TimelineLink />
      <ConnectLink />
      <Link
        href="/packet"
        className="mt-6 block rounded-2xl bg-ink-900 p-5 text-white hover:bg-ink-800"
      >
        <span className="block text-xl font-medium">{t("en", "nav.packet")}</span>
        {t("en", "records.packet.about")}
      </Link>
    </main>
  );
}
