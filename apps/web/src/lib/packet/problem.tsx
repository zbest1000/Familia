"use client";

import { type CopyKey, t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import Link from "next/link";

import { label, type RecordKind, recordPage } from "@/lib/records/kinds";

import type { PacketItemKind, UnprintablePlace } from "@familia/domain";
import type { PacketProblem } from "@familia/sdk";

const PAGES: Partial<Record<UnprintablePlace["kind"], RecordKind>> = {
  allergy: "allergies",
  medication: "medications",
  condition: "conditions",
  immunization: "vaccines",
  encounter: "visits",
} satisfies Partial<Record<PacketItemKind, RecordKind>>;

/** What each field is called in the form of its record. */
const FIELDS: Record<string, CopyKey> = {
  name: "field.name",
  allergen: "field.allergen",
  reaction: "field.reaction",
  doseText: "field.dose",
  doseUnit: "field.dose",
  route: "field.route",
  frequencyText: "field.frequency",
  prescriber: "field.prescriber",
  pharmacy: "field.pharmacy",
  lotNumber: "field.lotNumber",
  providerName: "field.providerName",
  facilityName: "field.facilityName",
  location: "field.location",
  notes: "field.notes",
};
const fieldOf = ({ kind, field }: UnprintablePlace): string => {
  if (field === "reason") {
    return t("en", kind === "encounter" ? "field.visitReason" : "field.reason");
  }
  return Object.hasOwn(FIELDS, field) ? t("en", FIELDS[field] as CopyKey) : "";
};

/** One line for each record. Of a sensitive one, it says that it is one, and never its name. */
function linesOf(places: UnprintablePlace[]) {
  const records = new Map<
    string,
    { kind: RecordKind; place: UnprintablePlace; fields: string[] }
  >();
  for (const place of places) {
    const kind = PAGES[place.kind];
    if (!kind || !place.id) continue;
    const key = `${place.kind} ${place.id}`;
    const line = records.get(key) ?? { kind, place, fields: [] };
    line.fields = [...new Set([...line.fields, fieldOf(place)])];
    records.set(key, line);
  }
  return [...records.values()];
}

/** Why there is no PDF, where the reason is something that the person can change. */
export function PacketProblemText({ problem }: { problem: PacketProblem }) {
  if (problem.is !== "unprintable") {
    return (
      <Text emphasis="error" className="text-sm">
        {textOf(problem)}
      </Text>
    );
  }
  const { places } = problem;
  const isSensitive = places.some(({ sensitive }) => sensitive);
  return (
    <>
      <Text emphasis="error" className="text-sm">
        {t("en", "packet.unprintable")}
      </Text>
      <ul className="text-sm">
        {linesOf(places).map(({ kind, place, fields }) => (
          <li key={place.id}>
            <Link
              href={recordPage(kind, place.id ?? "")}
              className="inline-flex min-h-11 items-center underline"
            >
              {t("en", "packet.unprintable.place", {
                kind: t("en", label(kind, place.sensitive ? "sensitive" : "one")),
                field: fields.join(", "),
              })}
            </Link>
          </li>
        ))}
        {places.some(({ kind }) => kind === "answer") ? (
          <li className="py-2">{t("en", "packet.unprintable.answer")}</li>
        ) : null}
      </ul>
      {isSensitive ? (
        <Text className="text-sm">{t("en", "packet.unprintable.sensitive")}</Text>
      ) : null}
    </>
  );
}

function textOf(problem: Exclude<PacketProblem, { is: "unprintable" }>): string {
  switch (problem.is) {
    case "choiceChanged":
      return t("en", "packet.choiceChanged");
    case "tooLarge":
      return t("en", "packet.tooLarge");
    case "tooMany":
      return problem.seconds > 60
        ? t("en", "packet.tooMany", { minutes: Math.ceil(problem.seconds / 60) })
        : t("en", "packet.oneAtATime");
  }
}
