// Doctor packet PDF generator. Pure server-side render via pdfkit so we
// don't ship any chrome/puppeteer deps. Per docs/03 Flow 11 — outputs a
// scannable summary the user can hand to a doctor.
//
// It has no allergies and no visits: the app can't record either yet, and a doctor
// could read an empty list as "no allergies". It says so instead.

import { Readable } from "node:stream";

import { POLICY_VERSION } from "@familia/consent-engine";
import { APP_NAME, t } from "@familia/copy";
import { recordMarks } from "@familia/domain";
import { Injectable, NotFoundException } from "@nestjs/common";
import PDFDocument from "pdfkit";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { knownPart } from "../health-records/stored-date";

import { BOLD, printable, REGULAR, toPrintable } from "./printable";

// A doctor must not read something ruled out or withdrawn as something the patient has.
const NOT_DENIED = { notIn: ["refuted", "entered_in_error"] };

// "Unknown" is listed and marked, because the record may well be current. So is what is
// paused or in remission: a doctor who doesn't read it would not know to ask.
const LISTED_MEDICATIONS = { in: ["active", "paused", "unknown"] };
const LISTED_CONDITIONS = { in: ["active", "in_remission", "unknown"] };

const MARGIN = 56;
/** For the page number, beside the name at the foot of a page. */
const PAGE_NUMBER_WIDTH = 90;

type ReqMeta = { actorUserId: string; clientIp?: string | null };

export type PacketOptions = {
  reason?: string;
  includeMedications?: boolean;
  includeConditions?: boolean;
};

@Injectable()
export class PacketService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  async generate(opts: PacketOptions, meta: ReqMeta): Promise<NodeJS.ReadableStream> {
    // The audit entry is written before the packet leaves: no entry, no packet.
    const records = await this.db.read(meta.actorUserId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: meta.actorUserId } });
      if (!user) throw new NotFoundException("user");

      const userId = meta.actorUserId;
      const [meds, conditions] = await Promise.all([
        opts.includeMedications !== false
          ? tx.medication.findMany({
              where: { userId, status: LISTED_MEDICATIONS },
              orderBy: [{ status: "asc" }, { name: "asc" }],
              select: {
                name: true,
                source: true,
                status: true,
                doseText: true,
                doseValue: true,
                doseUnit: true,
                route: true,
                frequencyText: true,
                reason: true,
              },
            })
          : Promise.resolve([]),
        opts.includeConditions !== false
          ? tx.condition.findMany({
              where: {
                userId: meta.actorUserId,
                status: LISTED_CONDITIONS,
                verificationStatus: NOT_DENIED,
              },
              orderBy: [{ status: "asc" }, { name: "asc" }],
              select: {
                name: true,
                status: true,
                source: true,
                verificationStatus: true,
                severity: true,
                onsetDate: true,
                onsetDatePrecision: true,
              },
            })
          : Promise.resolve([]),
      ]);

      const emptyLines = {
        meds: await emptyLine(opts.includeMedications, meds, () =>
          tx.medication.count({ where: { userId } }),
        ),
        conditions: await emptyLine(opts.includeConditions, conditions, () =>
          tx.condition.count({ where: { userId } }),
        ),
      };

      // Before the entry: a packet that can't be printed is not made.
      const content = printed({ user, meds, conditions, reason: opts.reason });

      await this.audit.write(
        {
          eventType: "export.generated",
          subjectId: meta.actorUserId,
          actorUserId: meta.actorUserId,
          targetUserId: meta.actorUserId,
          fromState: null,
          toState: "generated",
          metadata: { format: "pdf" },
          policyVersion: POLICY_VERSION,
          requestSource: "api",
          clientIp: meta.clientIp ?? null,
        },
        tx,
      );
      return { ...content, emptyLines };
    });

    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
      // The foot of a page says how many there are.
      bufferPages: true,
      font: REGULAR,
      info: {
        Title: t("en", "packet.documentTitle"),
        Author: APP_NAME,
        Subject: records.reason || "Health summary",
      },
    });
    const stream = Readable.from(toAsyncIterable(doc));
    // Render then end. doc.end() must come after content is queued.
    render(doc, records);

    return stream;
  }
}

type StoredContent = {
  user: {
    firstName: string;
    lastName: string | null;
    dateOfBirth: Date | null;
    bloodType: string | null;
  };
  meds: Array<{
    name: string;
    source: string;
    status: string;
    doseText: string | null;
    doseValue: number | null;
    doseUnit: string | null;
    route: string | null;
    frequencyText: string | null;
    reason: string | null;
  }>;
  conditions: Array<{
    name: string;
    source: string;
    status: string;
    verificationStatus: string;
    severity: string | null;
    onsetDate: Date | null;
    onsetDatePrecision: string;
  }>;
  reason: string | undefined;
};

type Content = {
  /** Null if it has letters that the file can't show. */
  name: string | null;
  dateOfBirth: string | undefined;
  bloodType: string;
  reason: string;
  meds: Array<{ line: string; reason: string }>;
  conditions: string[];
};

/**
 * The words of the packet. Everything that a person or another system wrote goes
 * through `printable`, which refuses what the font can't show.
 */
function printed({ user, meds, conditions, reason }: StoredContent): Content {
  return {
    name: nameOf(user),
    dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10),
    bloodType: printable("user.bloodType", user.bloodType),
    reason: printable("reason", reason),
    meds: meds.map((m) => ({
      line: joined([
        `• ${printable("medication.name", m.name, m.name)}`,
        m.status === "paused" && t("en", "record.status.paused"),
        doseOf(m),
        printable("medication.route", m.route, m.name),
        printable("medication.frequencyText", m.frequencyText, m.name),
        ...marksOf(m),
      ]),
      reason: printable("medication.reason", m.reason, m.name),
    })),
    conditions: conditions.map((c) =>
      joined([
        `• ${printable("condition.name", c.name, c.name)}`,
        c.status === "in_remission" && t("en", "record.status.in_remission"),
        // Left out if it is not known, as on the website.
        c.severity !== "unknown" && c.severity,
        c.onsetDate && `onset ${knownPart(c.onsetDate, c.onsetDatePrecision)}`,
        ...marksOf(c),
      ]),
    ),
  };
}

const joined = (parts: Array<string | false | null>) => parts.filter(Boolean).join("  ·  ");

/** Null leaves a line to write it on. Refusing would ask people to change their real name. */
function nameOf(user: StoredContent["user"]): string | null {
  const names = [user.firstName, user.lastName].map(toPrintable);
  if (names.some(({ missing }) => missing.length > 0)) return null;
  return names.flatMap(({ text }) => text || []).join(" ") || "—";
}

/** What the person wrote, or else the number and unit that came from another system. */
function doseOf(m: StoredContent["meds"][number]): string {
  const text = printable("medication.doseText", m.doseText, m.name);
  if (text || m.doseValue === null) return text;
  // All digits, and never "1e-7".
  const value = new Intl.NumberFormat("en-US", {
    useGrouping: false,
    maximumSignificantDigits: 15,
  }).format(m.doseValue);
  const unit = printable("medication.doseUnit", m.doseUnit, m.name);
  return unit ? `${value} ${unit}` : t("en", "packet.doseWithoutUnit", { value });
}

function render(
  doc: PDFKit.PDFDocument,
  args: Content & { emptyLines: Record<"meds" | "conditions", string | undefined> },
): void {
  // Room for the foot, however long the name is. Before any text, which stops above it.
  const foot = [
    args.name ?? t("en", "packet.nameByHandShort"),
    args.dateOfBirth && t("en", "packet.dateOfBirth", { date: args.dateOfBirth }),
  ];
  const footText = foot.filter(Boolean).join("  ·  ");
  const width = doc.page.width - 2 * MARGIN;
  const footHeight = doc.fontSize(8).heightOfString(footText, { width: width - PAGE_NUMBER_WIDTH });
  const roomForFoot = () => (doc.page.margins.bottom = MARGIN + footHeight);
  roomForFoot();
  doc.on("pageAdded", roomForFoot);

  // Header.
  doc.fontSize(20).text("Patient health summary", { align: "left" });
  doc.moveDown(0.2);
  doc.fontSize(10).fillColor("#666").text(t("en", "packet.madeWith"));
  doc.fillColor("#000");
  doc.moveDown(1);

  // Patient block.
  doc.fontSize(12).text(args.name === null ? t("en", "packet.nameByHand") : `Name: ${args.name}`);
  if (args.dateOfBirth) doc.text(t("en", "packet.dateOfBirth", { date: args.dateOfBirth }));
  if (args.bloodType) doc.text(`Blood type: ${args.bloodType}`);
  if (args.reason) {
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor("#444").text(`For: ${args.reason}`);
    doc.fillColor("#000");
  }
  doc.moveDown(1);

  // Before any list, where a doctor who only looks at the top sees it.
  doc.fontSize(12).font(BOLD).text(t("en", "packet.noAllergyInformation"));
  doc.font(REGULAR);
  doc.moveDown(0.5);

  const meds = args.meds.map(({ line, reason }) => ({
    line,
    reason: reason && `     for ${reason}`,
  }));
  section(doc, t("en", "packet.medications"), args.emptyLines.meds, meds);
  doc.moveDown(0.5);

  const conditions = args.conditions.map((line) => ({ line, reason: "" }));
  section(doc, t("en", "packet.conditions"), args.emptyLines.conditions, conditions);

  doc.moveDown(2);
  doc
    .fontSize(8)
    .fillColor("#666")
    .text(
      t("en", "packet.madeOn", { time: new Date().toISOString().slice(0, 16).replace("T", " ") }),
      { align: "center" },
    )
    .fillColor("#000");

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    // Below the margin, where any text would otherwise start another page.
    doc.page.margins.bottom = 0;
    const y = doc.page.height - MARGIN - footHeight + 14;
    doc.fontSize(8).fillColor("#444");
    doc.text(footText, MARGIN, y, { width: width - PAGE_NUMBER_WIDTH });
    doc.text(
      t("en", "packet.page", { page: String(i + 1), pages: String(count) }),
      MARGIN + width - PAGE_NUMBER_WIDTH,
      y,
      { width: PAGE_NUMBER_WIDTH, align: "right" },
    );
  }
  doc.end();
}

/**
 * What a section without entries says. "None on file" can be read as "takes
 * no medicines", so it is used only when the person has no such record at all.
 */
async function emptyLine(
  isIncluded: boolean | undefined,
  shown: unknown[],
  countAll: () => Promise<number>,
): Promise<string | undefined> {
  if (isIncluded === false) return t("en", "packet.notIncluded");
  if (shown.length > 0) return undefined;
  return t("en", (await countAll()) > 0 ? "packet.nothingCurrent" : "packet.nothingOnFile");
}

function marksOf(record: Parameters<typeof recordMarks>[0]): string[] {
  return recordMarks(record).map((mark) => t("en", `record.${mark}`));
}

type Entry = { line: string; reason: string };

function section(
  doc: PDFKit.PDFDocument,
  title: string,
  empty: string | undefined,
  entries: Entry[],
) {
  doc.moveDown(0.5);
  // The title goes to the next page with the first entry.
  const titleHeight = 1.5 * doc.fontSize(13).heightOfString(title);
  startPageUnlessFits(doc, titleHeight + (entries[0] ? heightOf(doc, entries[0]) : titleHeight));
  doc.fontSize(13).fillColor("#000").text(title);
  doc
    .moveTo(doc.x, doc.y)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .strokeColor("#ccc")
    .stroke();
  doc.moveDown(0.3);
  if (empty) doc.fontSize(11).fillColor("#666").text(empty).fillColor("#000");
  for (const entry of entries) {
    startPageUnlessFits(doc, heightOf(doc, entry));
    doc.fontSize(11).text(entry.line);
    if (entry.reason) doc.fontSize(10).fillColor("#444").text(entry.reason).fillColor("#000");
  }
}

function heightOf(doc: PDFKit.PDFDocument, { line, reason }: Entry): number {
  const height = doc.fontSize(11).heightOfString(line);
  return reason ? height + doc.fontSize(10).heightOfString(reason) : height;
}

/** Nobody should read half an entry. One that is longer than a page starts where it is. */
function startPageUnlessFits(doc: PDFKit.PDFDocument, height: number): void {
  const { top, bottom } = doc.page.margins;
  const end = doc.page.height - bottom;
  if (doc.y + height > end && height <= end - top) doc.addPage();
}

// pdfkit emits Node 'data' events synchronously after .end(). Wrap as async iterable.
async function* toAsyncIterable(doc: PDFKit.PDFDocument): AsyncGenerator<Buffer> {
  const chunks: Buffer[] = [];
  let resolveData: (() => void) | null = null;
  let ended = false;
  doc.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
    if (resolveData) {
      resolveData();
      resolveData = null;
    }
  });
  doc.on("end", () => {
    ended = true;
    if (resolveData) {
      resolveData();
      resolveData = null;
    }
  });

  while (true) {
    if (chunks.length === 0 && !ended) {
      await new Promise<void>((r) => (resolveData = r));
    }
    while (chunks.length > 0) {
      yield chunks.shift()!;
    }
    if (ended) return;
  }
}
