"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";

import { type Form, NewSheets } from "@/lib/folders";

const FORMS: Form[] = [
  {
    kind: "conditions",
    href: "/records/conditions/new",
    name: "add.condition",
    about: "add.condition.about",
  },
  {
    kind: "medications",
    href: "/records/medications/new",
    name: "add.medication",
    about: "add.medication.about",
  },
  {
    kind: "allergies",
    href: "/records/allergies/new",
    name: "add.allergy",
    about: "add.allergy.about",
  },
  {
    kind: "vaccines",
    href: "/records/vaccines/new",
    name: "add.vaccine",
    about: "add.vaccine.about",
  },
  { kind: "visits", href: "/records/visits/new", name: "add.visit", about: "add.visit.about" },
  {
    kind: "documents",
    href: "/records/documents",
    name: "add.document",
    about: "add.document.about",
  },
];

export default function AddPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.add")}</Heading>
      <Text emphasis="secondary" className="mt-1">
        {t("en", "add.intro")}
      </Text>
      <Link href="/checkin" className="group my-6 block rounded-xl bg-ink-900 p-4 text-white">
        <span className="block font-title text-xl font-semibold group-hover:underline">
          {t("en", "add.checkIn")}
        </span>
        {t("en", "add.checkIn.about")}
      </Link>
      <NewSheets items={FORMS} />
    </main>
  );
}
