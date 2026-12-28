"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";

import { CycleLink } from "@/lib/cycle/link";
import { type Form, FormTiles } from "@/lib/record-looks";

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
  { kind: "results", href: "/records/results/new", name: "add.result", about: "add.result.about" },
  {
    kind: "measurements",
    href: "/records/measurements/new",
    name: "measurements.add.short",
    about: "measurements.add.about",
  },
  {
    kind: "documents",
    href: "/records/documents",
    name: "add.document",
    about: "add.document.about",
  },
  {
    kind: "insurance",
    href: "/records/insurance/new",
    name: "insurance.add.short",
    about: "insurance.add.about",
  },
];

export default function AddPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.add")}</Heading>
      <Text emphasis="secondary" className="mt-1">
        {t("en", "add.intro")}
      </Text>
      <Link
        href="/checkin"
        className="my-6 block rounded-2xl bg-ink-900 p-5 text-white hover:bg-ink-800"
      >
        <span className="block text-xl font-medium">{t("en", "add.checkIn")}</span>
        {t("en", "add.checkIn.about")}
      </Link>
      <FormTiles items={FORMS} />
      <CycleLink />
    </main>
  );
}
