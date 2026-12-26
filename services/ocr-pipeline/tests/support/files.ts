// Files for the tests, made here: synthetic text only.

import { type Canvas, createCanvas } from "canvas";

export const LINES = ["Lab report", "LDL: 110 mg/dL", "Cholesterol: 195 mg/dL"];

function draw(lines: string[]): Canvas {
  const canvas = createCanvas(700, 60 + lines.length * 60);
  const context = canvas.getContext("2d");
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "black";
  context.font = "36px sans-serif";
  lines.forEach((line, i) => context.fillText(line, 30, 70 + i * 60));
  return canvas;
}

/** A photo of the lines, as a PNG. */
export const picture = (lines = LINES): Buffer => draw(lines).toBuffer("image/png");

/** A PNG that stops after its header. */
export const brokenPicture = (): Buffer => picture().subarray(0, 60);

/** A PDF whose pages are pictures, with no text layer. */
export function scannedPdf(pageCount = 1, lines = LINES): Buffer {
  const page = draw(lines);
  const pdf = createCanvas(page.width, page.height, "pdf");
  const context = pdf.getContext("2d");
  for (let i = 0; i < pageCount; i++) {
    if (i > 0) context.addPage(page.width, page.height);
    context.drawImage(page, 0, 0);
  }
  return pdf.toBuffer("application/pdf");
}
