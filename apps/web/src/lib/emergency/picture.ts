"use client";

import { t } from "@familia/copy";
import { encode } from "uqr";

import { dateInWords } from "@/lib/details-form";
import { shownName } from "@/lib/names";

import type { EmergencyView } from "@familia/domain";

// The code as a picture, to print or to use as a wallpaper. It is drawn here in the page, so
// the link goes to no other service.

const WIDTH = 1080;
const MARGIN = 80;
const CODE = 720;

type Line = { text: string; size: number; weight?: number; gap?: number };

/** What can be read without scanning: only what is on the card, and only if they chose it. */
function linesOf(card: EmergencyView | null): Line[] {
  const lines: Line[] = [{ text: t("en", "emergency.code.pictureText"), size: 48, weight: 600 }];
  if (!card) return lines;
  const title = (text: string): Line => ({ text, size: 34, weight: 600, gap: 28 });
  if (card.name) lines.push({ text: shownName(card.name), size: 52, weight: 600, gap: 36 });
  lines.push(title(t("en", "emergency.card.allergies")));
  for (const { name, fromClinician } of card.allergies) {
    lines.push({ text: name, size: 40 });
    if (fromClinician) lines.push({ text: t("en", "record.fromClinician"), size: 30 });
  }
  if (card.allergies.length === 0) {
    lines.push({ text: t("en", "emergency.card.noAllergies"), size: 34 });
  }
  if (card.contacts.length > 0) lines.push(title(t("en", "emergency.card.contacts")));
  for (const { name, phone } of card.contacts) {
    lines.push({ text: `${shownName(name)} · ${phone}`, size: 40 });
  }
  lines.push({ text: t("en", "emergency.card.notVerified"), size: 30, gap: 36 });
  const time = dateInWords(card.updatedAt);
  return [...lines, { text: t("en", "emergency.card.updated", { time }), size: 30 }];
}

/** The rows that a text takes. A word that is wider than the picture goes on in the next. */
function rowsOf(pen: CanvasRenderingContext2D, text: string, width: number): string[] {
  const fits = (row: string) => pen.measureText(row).width <= width;
  const rows: string[] = [];
  let row = "";
  for (const word of text.split(" ")) {
    const longer = row ? `${row} ${word}` : word;
    if (fits(longer)) {
      row = longer;
      continue;
    }
    if (row) rows.push(row);
    row = "";
    for (const letter of word) {
      if (row && !fits(row + letter)) {
        rows.push(row);
        row = "";
      }
      row += letter;
    }
  }
  return [...rows, row];
}

/** A PNG with the code for `url`, and with what is on `card` below it, if one is given. */
export async function pictureOf(url: string, card: EmergencyView | null): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("no canvas");
  const fontOf = ({ size, weight = 400 }: Line) => `${weight} ${size}px sans-serif`;
  const texts = linesOf(card).map((line) => {
    pen.font = fontOf(line);
    return { line, rows: rowsOf(pen, line.text, WIDTH - 2 * MARGIN) };
  });
  const heightOf = ({ line, rows }: (typeof texts)[number]) =>
    (line.gap ?? 0) + rows.length * line.size * 1.35;

  canvas.width = WIDTH;
  canvas.height = MARGIN + CODE + texts.reduce((sum, one) => sum + heightOf(one), 0) + MARGIN;
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = "black";
  // The same as QrCode (lib/qr-code.tsx): with the empty border that is part of the standard.
  const { size, data } = encode(url, { ecc: "M", border: 4 });
  const square = Math.floor(CODE / size);
  const left = Math.round((WIDTH - square * size) / 2);
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) pen.fillRect(left + x * square, MARGIN + y * square, square, square);
    }),
  );
  pen.textAlign = "center";
  pen.textBaseline = "top";
  let y = MARGIN + CODE;
  for (const { line, rows } of texts) {
    pen.font = fontOf(line);
    y += line.gap ?? 0;
    for (const row of rows) {
      pen.fillText(row, WIDTH / 2, y);
      y += line.size * 1.35;
    }
  }
  return new Promise((done, fail) =>
    canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("no picture"))), "image/png"),
  );
}
