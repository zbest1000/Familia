// What somebody filled in or noted on a page. A PDF holds it apart from the page's own text,
// and PDF.js does not count it to that text.

import type { PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

/** What we use of PDF.js's description. pdfjs.ts adds the last four. */
type Annotation = {
  subtype: string;
  annotationFlags?: number;
  contentsObj?: { str: string };
  richText?: { str: string } | null;
  textContent?: string[];

  fieldType?: string | null;
  fieldFlags?: number;
  fieldName?: string;
  alternativeText?: string;
  fieldValue?: string | string[] | null;
  options?: { exportValue: string | null; displayValue: string | null }[];
  checkBox?: boolean;
  radioButton?: boolean;
  buttonValue?: string | null;
  exportValue?: string;

  /** Without a default, which nobody filled in. */
  ownValue?: string | string[] | null;
  /** There is a value, but it is no text. */
  isUnreadable?: boolean;
  /** How a box is drawn. */
  state?: string | null;
  /** The names of the boxes of a group, whose states are then only numbers. */
  stateNames?: (string | null)[];
};

const HIDDEN = 2 | 32;
const PASSWORD = 1 << 13;

const listOf = (value: string | string[] | null | undefined): string[] =>
  [value ?? []].flat().filter((text) => text.trim() !== "");

/** Of a text or a choice. */
function valuesOf({ ownValue, fieldValue, options, textContent }: Annotation): string[] {
  let values = listOf(ownValue);
  // A list can say only which of its lines are chosen.
  if (values.length === 0 && options && ownValue !== undefined) values = listOf(fieldValue);
  if (options) {
    values = values.map(
      (value) => options.find((option) => option.exportValue === value)?.displayValue ?? value,
    );
  }
  // No value, but the field is drawn with one.
  return values.length > 0 ? values : listOf(textContent);
}

function tickedName(box: Annotation): string | null {
  const { ownValue, exportValue, buttonValue, state, stateNames } = box;
  const own = listOf(ownValue)[0];
  let ticked = state;
  if (!ticked) {
    const drawnAs = box.radioButton ? buttonValue : exportValue;
    // Without a drawing, nothing says which box of a group it is, but the value does.
    ticked = !drawnAs || own === drawnAs ? own : null;
  }
  if (!ticked || ticked === "Off") return null;
  return (/^\d+$/.test(ticked) && stateNames?.[Number(ticked)]) || ticked;
}

export type Filled = { text: string; isComplete: boolean };

export async function filledIn(page: PDFPageProxy): Promise<Filled> {
  // Twice the same is one group of boxes.
  const lines = new Set<string>();
  let isComplete = true;
  for (const annotation of (await page.getAnnotations()) as Annotation[]) {
    const { subtype, annotationFlags = 0, fieldType, fieldFlags = 0 } = annotation;
    if (annotationFlags & HIDDEN) continue;
    if (subtype !== "Widget") {
      // A link's says where it goes, and a popup's is that of its note.
      if (subtype === "Link" || subtype === "Popup") continue;
      const { contentsObj, richText, textContent } = annotation;
      lines.add(contentsObj?.str || richText?.str || (textContent ?? []).join("\n"));
      continue;
    }
    if (fieldType === "Sig" || (fieldType === "Tx" && fieldFlags & PASSWORD)) continue;
    const label = annotation.alternativeText ?? "";
    let values: string[];
    if (fieldType === "Btn") {
      if (!annotation.checkBox && !annotation.radioButton) continue;
      const ticked = tickedName(annotation);
      if (ticked) lines.add([label || annotation.fieldName, ticked].filter(Boolean).join(": "));
      values = ticked ? [ticked] : [];
    } else {
      values = valuesOf(annotation);
      if (values.length > 0) lines.add([label, values.join(", ")].filter(Boolean).join(": "));
    }
    if (annotation.isUnreadable && values.length === 0) isComplete = false;
  }
  return { text: [...lines].filter((line) => line.trim() !== "").join("\n"), isComplete };
}
