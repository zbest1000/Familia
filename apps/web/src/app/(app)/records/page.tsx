"use client";

import { type CopyKey, t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";

import { LIST as CARE_TEAM } from "@/lib/care-team/pages";
import { LIST as CHECK_INS } from "@/lib/check-ins/answers";
import { CONNECT_PAGE } from "@/lib/connect/pages";
import { PLANS } from "@/lib/insurance/pages";
import { LinkList } from "@/lib/link-list";
import { LIST as MEASUREMENTS } from "@/lib/measurements/words";
import { KindList } from "@/lib/record-looks";
import { label, listPage, RECORD_KINDS } from "@/lib/records/kinds";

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
              kind: "measurements",
              name: "measurements.title",
              note: t("en", "measurements.about"),
              href: MEASUREMENTS,
            },
            {
              kind: "checkIns",
              name: "journal.title",
              note: t("en", "journal.about"),
              href: CHECK_INS,
            },
            {
              kind: "documents",
              name: "nav.documents",
              note: t("en", "records.documents.about"),
              href: "/records/documents",
            },
          ]}
        />
      </div>
      <div className="mt-6">
        <KindList
          items={[
            {
              kind: "careTeam",
              name: "careTeam.title",
              note: t("en", "careTeam.about"),
              href: CARE_TEAM,
            },
            {
              kind: "insurance",
              name: "insurance.title",
              note: t("en", "insurance.about"),
              href: PLANS,
            },
          ]}
        />
      </div>
      <LinkList
        items={[
          { href: "/records/timeline", name: "timeline.title", about: "timeline.about" },
          { href: "/records/doses", name: "doses.title", about: "doses.about" },
          { href: CONNECT_PAGE, name: "connect.title", about: "connect.link.about" },
        ]}
      />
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
