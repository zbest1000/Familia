"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";

import { LinkList, type LinkListItem } from "@/lib/link-list";

const KINDS: LinkListItem[] = [
  { href: "/checkin", name: "add.checkIn", about: "add.checkIn.about" },
  { href: "/health?add=condition", name: "add.condition", about: "add.condition.about" },
  { href: "/health?add=medication", name: "add.medication", about: "add.medication.about" },
  { href: "/vault", name: "add.document", about: "add.document.about" },
];

export default function AddPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.add")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "add.intro")}
      </Text>
      <LinkList items={KINDS} />
    </main>
  );
}
