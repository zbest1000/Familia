// What came from a hospital or a laboratory, and all that did not.

import { type CopyKey, t } from "@familia/copy";

import { label } from "./kinds.js";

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
export function missingLines({ unreadable, notRead, cutOff }: ConnectMissing): string[] {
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

/** What one import did, a line for each thing. */
export function importLines(result: ConnectImport): string[] {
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
  return lines;
}
