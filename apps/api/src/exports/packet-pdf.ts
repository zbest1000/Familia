// Draws the doctor packet with pdfkit, on our own server and without a browser.
//
// It has tags for screen readers: language, title, headings, lists, and the order to read in.
// The foot of a page and "continued" are marked as decoration, so that they are not read out in
// the middle of a list. It doesn't claim to follow PDF/UA, which nobody has checked.

import { APP_NAME, t } from "@familia/copy";
import PDFDocument from "pdfkit";

import { BOLD, REGULAR } from "./printable";

import type { Entry } from "./describe";
import type { Block, Content } from "./packet-content";

const MARGIN = 56;
/** For the page number, beside the name at the foot of a page. */
const PAGE_NUMBER_WIDTH = 100;
/** Above the text of a page that goes on with a list. */
const CONTINUED_HEIGHT = 22;
/** How long others may have to wait while this draws. */
const SLICE_MS = 10;

const DARK = "#000";
const GREY = "#444";
const STYLES = {
  name: { font: BOLD, size: 11, color: DARK },
  text: { font: REGULAR, size: 10, color: DARK },
  marks: { font: REGULAR, size: 9, color: GREY },
} as const;
type Style = keyof typeof STYLES;
type Line = { style: Style; text: string };

type Doc = PDFKit.PDFDocument;
type Element = ReturnType<Doc["struct"]>;

export async function drawPacket(content: Content): Promise<Buffer> {
  const doc: Doc = new PDFDocument({
    size: "LETTER",
    margin: MARGIN,
    // The foot of a page says how many there are.
    bufferPages: true,
    font: REGULAR,
    pdfVersion: "1.7",
    tagged: true,
    lang: "en",
    displayTitle: true,
    // The same in every packet. Nothing about the person or what is in it.
    info: { Title: t("en", "packet.documentTitle"), Author: APP_NAME },
  });
  const file = collect(doc);

  const foot = footOf(doc, content);
  // Which list goes on at the top of a page.
  const continued = new Map<number, string>();
  let list: string | null = null;
  const setMargins = () => {
    doc.page.margins.bottom = MARGIN + foot.height;
    if (list === null) return;
    const { start, count } = doc.bufferedPageRange();
    continued.set(start + count - 1, list);
    doc.page.margins.top = MARGIN + CONTINUED_HEIGHT;
    doc.y = doc.page.margins.top;
  };
  setMargins();
  doc.on("pageAdded", setMargins);

  const root = doc.struct("Document");
  doc.addStructure(root);
  drawHead(doc, root, content);

  const pause = pauses();
  for (const { title, blocks } of content.sections) {
    const [first] = blocks;
    const next = first?.type === "list" ? first.entries[0] && linesOf(first.entries[0]) : undefined;
    const nextHeight = next ? heightOf(doc, next) : 40;
    list = null;
    drawHeading(doc, root, title, nextHeight);
    list = title;
    for (const block of blocks) await drawBlock(doc, root, block, pause);
    list = null;
    await pause();
  }
  root.end();

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    drawFoot(doc, foot, { page: i + 1, pages: count, continued: continued.get(i) });
    await pause();
  }
  doc.end();
  return file;
}

/** Lets the server answer others, if this has kept it for a while. */
function pauses() {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < SLICE_MS) return;
    await new Promise((resolve) => setImmediate(resolve));
    since = performance.now();
  };
}

function collect(doc: Doc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

/** A part of the document that is read as one piece. */
function tag(doc: Doc, parent: Element, role: string, draw: () => void): void {
  parent.add(doc.struct(role, {}, draw));
}

function drawHead(doc: Doc, root: Element, content: Content): void {
  const { name, dateOfBirth, reason, madeOn, isIncomplete, withNotes } = content;
  tag(doc, root, "H1", () => doc.font(BOLD).fontSize(20).text(t("en", "pdf.title")));
  doc.moveDown(0.3);
  const about = [
    t("en", "pdf.madeOn", { time: madeOn }),
    t("en", "pdf.madeWith"),
    t("en", "pdf.holds"),
  ];
  for (const text of about) tag(doc, root, "P", () => draw(doc, { style: "marks", text }));
  doc.moveDown(0.8);

  const person = [
    name === null ? t("en", "pdf.nameByHand") : t("en", "pdf.name", { name }),
    ...(dateOfBirth === null ? [] : [t("en", "pdf.dateOfBirth", { date: dateOfBirth })]),
    ...(reason ? [t("en", "pdf.reason", { reason })] : []),
  ];
  for (const text of person) {
    tag(doc, root, "P", () => doc.font(REGULAR).fontSize(12).fillColor(DARK).text(text));
  }
  doc.moveDown(0.8);

  // Before any list, where someone who only looks at the top sees it.
  if (isIncomplete) {
    tag(doc, root, "P", () =>
      doc.font(BOLD).fontSize(12).fillColor(DARK).text(t("en", "pdf.incomplete")),
    );
  }
  if (!withNotes) {
    const text = t("en", "pdf.leftOut.notes");
    tag(doc, root, "P", () => draw(doc, { style: "text", text }));
  }
}

/** On the next page if what follows it doesn't fit below it. */
function drawHeading(doc: Doc, root: Element, title: string, nextHeight: number): void {
  const height = doc.font(BOLD).fontSize(13).heightOfString(title);
  const gap = 14;
  if (doc.y + gap + height + 6 + nextHeight > endOf(doc)) doc.addPage();
  else doc.y += gap;
  tag(doc, root, "H2", () => doc.font(BOLD).fontSize(13).fillColor(DARK).text(title));
  doc.outline.addItem(title);
  doc.markContent("Artifact", { type: "Layout" });
  doc
    .moveTo(MARGIN, doc.y + 1)
    .lineTo(doc.page.width - MARGIN, doc.y + 1)
    .strokeColor("#999")
    .stroke();
  doc.endMarkedContent();
  doc.y += 5;
}

async function drawBlock(
  doc: Doc,
  root: Element,
  block: Block,
  pause: () => Promise<void>,
): Promise<void> {
  if (block.type !== "list") {
    const line: Line = { style: block.type === "statement" ? "name" : "text", text: block.text };
    startPageUnlessFits(doc, heightOf(doc, [line]));
    tag(doc, root, "P", () => draw(doc, line));
    doc.y += 2;
    return;
  }
  const list = doc.struct("L");
  root.add(list);
  for (const entry of block.entries) {
    const lines = linesOf(entry);
    startPageUnlessFits(doc, heightOf(doc, lines));
    const item = doc.struct("LI");
    list.add(item);
    tag(doc, item, "LBody", () => {
      for (const line of lines) draw(doc, line);
    });
    item.end();
    doc.y += 6;
    await pause();
  }
  list.end();
}

function linesOf({ name, details, marks, notes }: Entry): Line[] {
  const lines: Line[] = [
    { style: "name", text: name },
    { style: "text", text: details.join("  ·  ") },
    { style: "marks", text: marks.join("  ·  ") },
    { style: "text", text: notes && labelledNotes(notes) },
  ];
  return lines.filter(({ text }) => text !== "");
}
const labelledNotes = (value: string) =>
  t("en", "pdf.labelled", { label: t("en", "pdf.field.notes"), value });

function use(doc: Doc, style: Style): Doc {
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const { font, size, color } = STYLES[style];
  return doc.font(font).fontSize(size).fillColor(color);
}

function draw(doc: Doc, { style, text }: Line): void {
  use(doc, style).text(text);
}

function heightOf(doc: Doc, lines: Line[]): number {
  return lines.reduce((sum, { style, text }) => sum + use(doc, style).heightOfString(text), 0);
}

const endOf = (doc: Doc) => doc.page.height - doc.page.margins.bottom;

/** Nobody should read half an entry. One that is longer than a page starts where it is. */
function startPageUnlessFits(doc: Doc, height: number): void {
  const end = endOf(doc);
  if (doc.y + height > end && height <= end - MARGIN - CONTINUED_HEIGHT) doc.addPage();
}

type Foot = { text: string; incomplete: string; height: number };

/** Room for it, however long the name is. */
function footOf(doc: Doc, { name, dateOfBirth, isIncomplete }: Content): Foot {
  const text = [
    name === null ? t("en", "pdf.nameByHandShort") : name,
    ...(dateOfBirth === null ? [] : [t("en", "pdf.dateOfBirth", { date: dateOfBirth })]),
  ].join("  ·  ");
  const incomplete = isIncomplete ? t("en", "pdf.incomplete") : "";
  const width = doc.page.width - 2 * MARGIN - PAGE_NUMBER_WIDTH;
  const measured = doc.font(REGULAR).fontSize(8).heightOfString(text, { width });
  return { text, incomplete, height: measured + (incomplete ? 11 : 0) };
}

function drawFoot(
  doc: Doc,
  { text, incomplete, height }: Foot,
  { page, pages, continued }: { page: number; pages: number; continued: string | undefined },
): void {
  // Below the margin, where any text would otherwise start another page.
  doc.page.margins.bottom = 0;
  const width = doc.page.width - 2 * MARGIN;
  if (continued) {
    doc.markContent("Artifact", { type: "Pagination" });
    doc.font(BOLD).fontSize(10).fillColor(GREY);
    const title = t("en", "pdf.continued", { title: continued });
    doc.text(title, MARGIN, MARGIN, { width, height: 12, ellipsis: true });
    doc.endMarkedContent();
  }
  const y = doc.page.height - MARGIN - height + 14;
  doc.markContent("Artifact", { type: "Pagination" });
  doc.font(REGULAR).fontSize(8).fillColor(GREY);
  doc.text(text, MARGIN, y, { width: width - PAGE_NUMBER_WIDTH });
  const below = doc.y;
  const number = t("en", "pdf.page", { page, pages });
  const right = MARGIN + width - PAGE_NUMBER_WIDTH;
  doc.text(number, right, y, { width: PAGE_NUMBER_WIDTH, align: "right" });
  if (incomplete) doc.text(incomplete, MARGIN, below + 1, { width });
  doc.endMarkedContent();
}
