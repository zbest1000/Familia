"use client";

import { t } from "@familia/copy";
import { unprintableRecords } from "@familia/records";
import { Text } from "@familia/ui-web";
import Link from "next/link";

import { recordPage } from "@/lib/records/kinds";

import type { PacketProblem } from "@familia/sdk";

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
        {unprintableRecords(places).map(({ kind, id, text }) => (
          <li key={id}>
            <Link
              href={recordPage(kind, id)}
              className="inline-flex min-h-11 items-center underline"
            >
              {text}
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
