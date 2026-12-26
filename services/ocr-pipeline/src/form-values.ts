// What somebody filled in or noted on a page. A PDF holds it apart from the page's own text,
// and PDF.js does not count it to that text.

import type { PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

/** What we use of PDF.js's description. pdfjs.ts adds the last four. */
type Annotation = {
  subtype: string;
  /** Left, bottom, right, top. */
  rect: [number, number, number, number];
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

const NAMELESS = "Field without a name";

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

/** `isThisOne` is false if the file only says what the group's answer is. */
function tickedState(box: Annotation, isAlone: boolean) {
  const { ownValue, exportValue, buttonValue, state, stateNames } = box;
  const own = listOf(ownValue)[0];
  let ticked = state;
  let isThisOne = true;
  if (!ticked) {
    const drawnAs = box.radioButton ? buttonValue : exportValue;
    ticked = !drawnAs || own === drawnAs ? own : null;
    isThisOne = !!drawnAs || isAlone;
  }
  if (!ticked || ticked === "Off") return null;
  const name = /^\d+$/.test(ticked) ? stateNames?.[Number(ticked)] : null;
  return { value: name || ticked, isThisOne };
}

/** From top to bottom, and from left to right what is beside each other. */
function inOrder(annotations: Annotation[]): Annotation[] {
  const rows: Annotation[][] = [];
  for (const annotation of [...annotations].sort((a, b) => b.rect[3] - a.rect[3])) {
    const row = rows.at(-1);
    const middle = (annotation.rect[1] + annotation.rect[3]) / 2;
    if (row?.[0] && middle > row[0].rect[1]) row.push(annotation);
    else rows.push([annotation]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.rect[0] - b.rect[0]));
}

const oneLine = (text = "") => text.replace(/\s+/g, " ").trim();

/** What goes on in a second line must not look like the answer to another question. */
const lineOf = (label: string, text: string) =>
  `${label}: ${text.trim().replace(/\s*[\r\n]+\s*/g, "\n  ")}`;

export type Filled = { text: string; isComplete: boolean };

export async function filledIn(page: PDFPageProxy): Promise<Filled> {
  // A link's text says where it goes, and a popup's is that of its note.
  const annotations = ((await page.getAnnotations()) as Annotation[]).filter(
    ({ subtype, annotationFlags = 0 }) =>
      !(annotationFlags & HIDDEN) && subtype !== "Link" && subtype !== "Popup",
  );
  const places = new Map<string, number>();
  for (const { fieldName = "" } of annotations) {
    places.set(fieldName, (places.get(fieldName) ?? 0) + 1);
  }

  const lines: string[] = [];
  // One field can be in several places. Without a name, nothing says that it is one.
  const said = new Set<string>();
  const add = (name: string, line: string) => {
    const key = `${name}\n${line}`;
    if (name && said.has(key)) return;
    said.add(key);
    lines.push(line);
  };

  let isComplete = true;
  for (const annotation of inOrder(annotations)) {
    const { fieldType, fieldFlags = 0, fieldName = "" } = annotation;
    if (annotation.subtype !== "Widget") {
      const { contentsObj, richText, textContent } = annotation;
      const note = contentsObj?.str || richText?.str || (textContent ?? []).join("\n");
      if (note.trim()) lines.push(lineOf("Note", note));
      continue;
    }
    if (fieldType === "Sig" || (fieldType === "Tx" && fieldFlags & PASSWORD)) continue;
    const name = oneLine(fieldName);
    const tooltip = oneLine(annotation.alternativeText);
    let isFilled: boolean;
    if (fieldType === "Btn") {
      if (!annotation.checkBox && !annotation.radioButton) continue;
      const ticked = tickedState(annotation, !name || places.get(fieldName) === 1);
      isFilled = ticked !== null;
      if (ticked) {
        const tip = ticked.isThisOne ? tooltip : "";
        const label = name && tip ? `${name} (${tip})` : name || tip || NAMELESS;
        add(fieldName, lineOf(label, ticked.value));
      }
    } else {
      const values = valuesOf(annotation);
      isFilled = values.length > 0;
      if (isFilled) add(fieldName, lineOf(tooltip || name || NAMELESS, values.join(", ")));
    }
    if (annotation.isUnreadable && !isFilled) isComplete = false;
  }
  return { text: lines.join("\n"), isComplete };
}
