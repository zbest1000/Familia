"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";

import { LinkList, type LinkListItem } from "@/lib/link-list";

const RECORDS: LinkListItem[] = [
  { href: "/records/conditions", name: "conditions.title", about: "records.conditions.about" },
  { href: "/records/medications", name: "medications.title", about: "records.medications.about" },
  { href: "/records/allergies", name: "allergies.title", about: "records.allergies.about" },
  { href: "/records/vaccines", name: "vaccines.title", about: "records.vaccines.about" },
  { href: "/records/visits", name: "visits.title", about: "records.visits.about" },
  { href: "/records/documents", name: "nav.documents", about: "records.documents.about" },
  { href: "/packet", name: "nav.packet", about: "records.packet.about" },
];

export default function RecordsPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.records")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "records.intro")}
      </Text>
      <LinkList items={RECORDS} />
    </main>
  );
}
