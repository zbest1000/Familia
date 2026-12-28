"use client";

import { type CopyKey, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";

import { label } from "@/lib/records/kinds";

import type { ConnectImport, ConnectKind, ConnectKindCounts, ConnectMissing } from "@familia/sdk";

const inOneLine = (kinds: ConnectKind[]) =>
  kinds.map((kind) => t("en", label(kind, "title"))).join(", ");
const withCounts = (counts: ConnectKindCounts) =>
  counts
    .map(({ kind, count }) =>
      t("en", "connect.kindCount", { kind: t("en", label(kind, "title")), count }),
    )
    .join(", ");

/** Nobody may think that a list is complete if it isn't. What names allergies comes first. */
function missingLines({ unreadable, notRead, cutOff }: ConnectMissing): string[] {
  const all: { kinds: ConnectKind[]; text: string }[] = [
    {
      kinds: unreadable.map(({ kind }) => kind),
      text: t("en", "connect.result.unreadable", { kinds: withCounts(unreadable) }),
    },
    { kinds: notRead, text: t("en", "connect.result.notRead", { kinds: inOneLine(notRead) }) },
    { kinds: cutOff, text: t("en", "connect.result.cutOff", { kinds: inOneLine(cutOff) }) },
  ];
  const hasNoAllergies = ({ kinds }: { kinds: ConnectKind[] }) => !kinds.includes("allergies");
  return all
    .filter(({ kinds }) => kinds.length > 0)
    .sort((a, b) => Number(hasNoAllergies(a)) - Number(hasNoAllergies(b)))
    .map(({ text }) => text);
}

/** What the last import could not bring in, for as long as it is so. */
export function MissingRecords({ missing }: { missing: ConnectMissing }) {
  return (
    <div className="mt-3 border-l-4 border-ink-900 pl-3">
      <Heading level={3} className="!text-base">
        {t("en", "connect.missing.title")}
      </Heading>
      <Lines lines={missingLines(missing)} />
    </div>
  );
}

/** What came in, and all that did not. */
export function ImportResult({ result }: { result: ConnectImport }) {
  const lines = (["added", "changed", "removedBefore"] as const).flatMap((name) => {
    // eslint-disable-next-line security/detect-object-injection -- one of the names above
    const count = result[name];
    if (count === 0) return [];
    const key = `connect.result.${name}.${count === 1 ? "one" : "many"}` as CopyKey;
    return [t("en", key, { count })];
  });
  if (result.added + result.changed === 0) lines.unshift(t("en", "connect.result.nothingNew"));
  lines.push(...missingLines(result));
  for (const name of ["withdrawn", "otherPerson"] as const) {
    // eslint-disable-next-line security/detect-object-injection -- one of the names above
    const kinds = withCounts(result[name]);
    if (kinds) lines.push(t("en", `connect.result.${name}`, { kinds }));
  }
  if (result.saysNoAllergies) lines.push(t("en", "connect.result.saysNoAllergies"));
  if (result.endedAnswers.length > 0) lines.push(t("en", "connect.result.endedAnswers"));
  return (
    <Card role="status" className="mt-4 w-full">
      <Heading level={3} data-focus tabIndex={-1} className="!text-base outline-none">
        {t("en", "connect.result.title")}
      </Heading>
      <Lines lines={lines} />
    </Card>
  );
}

const Lines = ({ lines }: { lines: string[] }) => (
  <ul className="mt-2 space-y-2">
    {lines.map((line) => (
      <li key={line}>
        <Text>{line}</Text>
      </li>
    ))}
  </ul>
);
