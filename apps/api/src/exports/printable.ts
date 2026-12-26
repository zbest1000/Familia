// The font of the doctor packet, and what it can show. The fonts that every PDF reader
// has know only the letters of Western Europe, and print others as wrong ones: a name or
// a "≤" would reach the doctor as nonsense.
//
// DejaVu Sans has Latin, Greek and Cyrillic letters and the usual medical signs. Its
// licence file is in the package, so in the container image too. A font for Chinese,
// Japanese and Korean alone would add more than 10 MB to the image, and Arabic or Hindi
// also need more than letters: their shapes and direction. So other text is refused, with
// the name of the field, instead of leaving out something a doctor may need to know.

import { t } from "@familia/copy";
import { UnprocessableEntityException } from "@nestjs/common";
import * as fontkit from "fontkit";

export const REGULAR = require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf");
export const BOLD = require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf");

const font = fontkit.openSync(REGULAR) as fontkit.Font;

/**
 * The scripts that come out right letter by letter, from left to right. The font has
 * some letters of others too, such as Arabic, which would be in the wrong order.
 */
const SCRIPTS =
  /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Common}\p{Script=Inherited}]$/u;

export type PacketField =
  | "reason"
  | "user.bloodType"
  | `medication.${"name" | "doseText" | "doseUnit" | "route" | "frequencyText" | "reason"}`
  | "condition.name";

/** The text on one line, as the packet can show it, and the characters that it can't. */
export function toPrintable(value: string | null | undefined): { text: string; missing: string[] } {
  const text = (value ?? "")
    .normalize("NFC")
    .replace(/[\p{White_Space}\p{Cc}]+/gu, " ")
    // They have no shape of their own, such as a soft hyphen or a mark for direction.
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
    .trim();
  return { text, missing: [...new Set(text)].filter((character) => !canShow(character)) };
}

/**
 * The text as the packet can show it. Otherwise answers with the field and characters,
 * and with the name of the `entry` in a list, so that the person can find it.
 */
export function printable(
  field: PacketField,
  value: string | null | undefined,
  entry?: string,
): string {
  const { text, missing } = toPrintable(value);
  if (missing.length === 0) return text;
  // Only to the person whose text it is. Never log it.
  const characters = missing.slice(0, 10).join(" ");
  const message = t("en", messageFor(field), {
    characters,
    field: t("en", `packet.field.${field}`),
    entry: entry ?? "",
  });
  throw new UnprocessableEntityException({
    error: "packet_unprintable_text",
    field,
    characters,
    ...(entry !== undefined && { entry }),
    message,
  });
}

function messageFor(field: PacketField) {
  if (field === "reason") return "packet.unprintableReason";
  if (field.startsWith("medication.")) return "packet.unprintableMedication";
  if (field === "condition.name") return "packet.unprintableCondition";
  return "packet.unprintable";
}

function canShow(character: string): boolean {
  return SCRIPTS.test(character) && font.hasGlyphForCodePoint(character.codePointAt(0) ?? 0);
}
