"use client";

import { type CopyKey, t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";

import { label } from "@/lib/records/kinds";

import type { ConnectImport, ConnectKind } from "@familia/sdk";

const COUNTED = [
  ...["added", "changed", "removedBefore", "withdrawn", "otherPerson", "unreadable"],
] as ("added" | "changed" | "removedBefore" | "withdrawn" | "otherPerson" | "unreadable")[];

const inOneLine = (kinds: ConnectKind[]) =>
  kinds.map((kind) => t("en", label(kind, "title"))).join(", ");

/** What came in, and all that did not: nobody may think that a list is complete if it isn't. */
export function ImportResult({ result }: { result: ConnectImport }) {
  const lines = COUNTED.flatMap((name) => {
    // eslint-disable-next-line security/detect-object-injection -- one of the names above
    const count = result[name];
    if (count === 0) return [];
    const key = `connect.result.${name}.${count === 1 ? "one" : "many"}` as CopyKey;
    return [t("en", key, { count })];
  });
  if (result.added + result.changed === 0) lines.unshift(t("en", "connect.result.nothingNew"));
  if (result.notRead.length > 0) {
    lines.push(t("en", "connect.result.notRead", { kinds: inOneLine(result.notRead) }));
  }
  if (result.cutOff.length > 0) {
    lines.push(t("en", "connect.result.cutOff", { kinds: inOneLine(result.cutOff) }));
  }
  if (result.saysNoAllergies) lines.push(t("en", "connect.result.saysNoAllergies"));
  if (result.endedAnswers.length > 0) lines.push(t("en", "connect.result.endedAnswers"));
  return (
    <Card role="status" className="mt-4 w-full">
      <Heading level={3} data-focus tabIndex={-1} className="!text-base outline-none">
        {t("en", "connect.result.title")}
      </Heading>
      <ul className="mt-2 space-y-2">
        {lines.map((line) => (
          <li key={line}>
            <Text>{line}</Text>
          </li>
        ))}
      </ul>
    </Card>
  );
}
