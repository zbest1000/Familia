// Doctor packet PDF generator. Pure server-side render via pdfkit so we
// don't ship any chrome/puppeteer deps. Per docs/03 Flow 11 — outputs a
// scannable summary the user can hand to a clinician.

import { Readable } from "node:stream";

import { POLICY_VERSION } from "@familia/consent-engine";
import { t } from "@familia/copy";
import { recordMarks } from "@familia/domain";
import { Injectable, NotFoundException } from "@nestjs/common";
import PDFDocument from "pdfkit";

import { AuditService } from "../audit/audit.service";
import { UserDbService } from "../common/user-db.service";
import { knownPart } from "../health-records/stored-date";

// A doctor must not read something ruled out or withdrawn as something the patient has.
const NOT_DENIED = { notIn: ["refuted", "entered_in_error"] };

// "Unknown" is listed and marked, because the record may well be current.
const LISTED = { in: ["active", "unknown"] };

type ReqMeta = { actorUserId: string; clientIp?: string | null };

export type PacketOptions = {
  reason?: string;
  includeMedications?: boolean;
  includeConditions?: boolean;
  includeAllergies?: boolean;
  includeRecentEncounters?: boolean;
};

@Injectable()
export class PacketService {
  constructor(
    private readonly db: UserDbService,
    private readonly audit: AuditService,
  ) {}

  async generate(opts: PacketOptions, meta: ReqMeta): Promise<NodeJS.ReadableStream> {
    // The audit entry is written before the packet leaves: no entry, no packet.
    const records = await this.db.run(meta.actorUserId, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: meta.actorUserId } });
      if (!user) throw new NotFoundException("user");

      const userId = meta.actorUserId;
      const [meds, conditions, allergies, encounters] = await Promise.all([
        opts.includeMedications !== false
          ? tx.medication.findMany({
              where: { userId, status: LISTED },
              orderBy: [{ status: "asc" }, { name: "asc" }],
              select: {
                name: true,
                source: true,
                status: true,
                doseText: true,
                frequencyText: true,
                reason: true,
              },
            })
          : Promise.resolve([]),
        opts.includeConditions !== false
          ? tx.condition.findMany({
              where: {
                userId: meta.actorUserId,
                status: LISTED,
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
        opts.includeAllergies !== false
          ? tx.allergy.findMany({
              where: {
                userId: meta.actorUserId,
                // Whatever its status: a doctor decides whether an old allergy still matters.
                verificationStatus: NOT_DENIED,
              },
              orderBy: [{ status: "asc" }, { allergen: "asc" }],
              select: {
                allergen: true,
                reaction: true,
                severity: true,
                status: true,
                source: true,
                verificationStatus: true,
              },
            })
          : Promise.resolve([]),
        opts.includeRecentEncounters !== false
          ? tx.encounter.findMany({
              where: {
                userId: meta.actorUserId,
                // Visits that did not take place, or not yet.
                status: { notIn: ["planned", "cancelled", "entered_in_error"] },
              },
              orderBy: { startTime: "desc" },
              take: 8,
              select: {
                type: true,
                source: true,
                status: true,
                providerName: true,
                facilityName: true,
                startTime: true,
                startTimePrecision: true,
                reason: true,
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
        allergies: await emptyLine(opts.includeAllergies, allergies, () =>
          tx.allergy.count({ where: { userId } }),
        ),
        encounters: await emptyLine(opts.includeRecentEncounters, encounters, () =>
          tx.encounter.count({ where: { userId } }),
        ),
      };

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
      return { user, meds, conditions, allergies, encounters, emptyLines };
    });

    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: 56, bottom: 56, left: 56, right: 56 },
      info: {
        Title: "FAMILIA — Patient packet",
        Author: "FAMILIA",
        Subject: opts.reason ?? "Health summary",
      },
    });
    const stream = Readable.from(toAsyncIterable(doc));
    // Render then end. doc.end() must come after content is queued.
    void this.render(doc, { ...records, reason: opts.reason });

    return stream;
  }

  private async render(
    doc: PDFKit.PDFDocument,
    args: {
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
      allergies: Array<{
        allergen: string;
        reaction: string | null;
        severity: string;
        status: string;
        source: string;
        verificationStatus: string;
      }>;
      encounters: Array<{
        type: string;
        source: string;
        status: string;
        providerName: string | null;
        facilityName: string | null;
        startTime: Date | null;
        startTimePrecision: string;
        reason: string | null;
      }>;
      emptyLines: Record<"meds" | "conditions" | "allergies" | "encounters", string | undefined>;
      reason?: string;
    },
  ) {
    const fullName = [args.user.firstName, args.user.lastName].filter(Boolean).join(" ");

    // Header.
    doc.fontSize(20).text("Patient health summary", { align: "left" });
    doc.moveDown(0.2);
    doc
      .fontSize(10)
      .fillColor("#666")
      .text("Generated by FAMILIA — patient-controlled record. Not a clinical document.");
    doc.fillColor("#000");
    doc.moveDown(1);

    // Patient block.
    doc.fontSize(12).text(`Name: ${fullName || "—"}`);
    if (args.user.dateOfBirth)
      doc.text(`Date of birth: ${args.user.dateOfBirth.toISOString().slice(0, 10)}`);
    if (args.user.bloodType) doc.text(`Blood type: ${args.user.bloodType}`);
    if (args.reason) {
      doc.moveDown(0.5);
      doc.fontSize(10).fillColor("#444").text(`For: ${args.reason}`);
      doc.fillColor("#000");
    }
    doc.moveDown(1);

    // Allergies (top of page — clinically critical).
    section(doc, "Allergies", args.emptyLines.allergies);
    for (const a of args.allergies) {
      let line = `• ${a.allergen}` + (a.severity ? `  (${a.severity})` : "");
      line += marksOf(a);
      if (a.status === "inactive") line += `  ·  ${t("en", "record.markedInactive")}`;
      if (a.status === "resolved") line += `  ·  ${t("en", "record.markedResolved")}`;
      doc.fontSize(11).text(line);
      if (a.reaction)
        doc.fontSize(10).fillColor("#444").text(`     ${a.reaction}`).fillColor("#000");
    }
    doc.moveDown(0.5);

    // Active medications.
    section(doc, "Active medications", args.emptyLines.meds);
    for (const m of args.meds) {
      let line = `• ${m.name}`;
      if (m.doseText) line += `  ·  ${m.doseText}`;
      if (m.frequencyText) line += `  ·  ${m.frequencyText}`;
      line += marksOf(m);
      doc.fontSize(11).text(line);
      if (m.reason)
        doc.fontSize(10).fillColor("#444").text(`     for ${m.reason}`).fillColor("#000");
    }
    doc.moveDown(0.5);

    // Active conditions.
    section(doc, "Active conditions", args.emptyLines.conditions);
    for (const c of args.conditions) {
      let line = `• ${c.name}`;
      if (c.severity) line += `  ·  ${c.severity}`;
      if (c.onsetDate) line += `  ·  onset ${knownPart(c.onsetDate, c.onsetDatePrecision)}`;
      line += marksOf(c);
      doc.fontSize(11).text(line);
    }
    doc.moveDown(0.5);

    // Recent encounters.
    section(doc, "Recent visits", args.emptyLines.encounters);
    for (const e of args.encounters) {
      const when = e.startTime ? knownPart(e.startTime, e.startTimePrecision) : "—";
      const place = [e.providerName, e.facilityName].filter(Boolean).join(", ");
      const line = `• ${when}  ·  ${e.type}${place ? `  ·  ${place}` : ""}`;
      doc.fontSize(11).text(line + marksOf(e));
      if (e.reason) doc.fontSize(10).fillColor("#444").text(`     ${e.reason}`).fillColor("#000");
    }

    doc.moveDown(2);
    doc
      .fontSize(8)
      .fillColor("#666")
      .text(
        `Generated ${new Date().toISOString()} · policy ${POLICY_VERSION} · this is a patient-prepared summary, not a clinical record.`,
        { align: "center" },
      )
      .fillColor("#000");

    doc.end();
  }
}

/**
 * What a section without entries says. "None on file" can be read as "no
 * allergies", so it is used only when the person has no such record at all.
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

function marksOf(record: Parameters<typeof recordMarks>[0]): string {
  return recordMarks(record)
    .map((mark) => `  ·  ${t("en", `record.${mark}`)}`)
    .join("");
}

function section(doc: PDFKit.PDFDocument, title: string, empty?: string) {
  doc.moveDown(0.5);
  doc.fontSize(13).fillColor("#000").text(title);
  doc
    .moveTo(doc.x, doc.y)
    .lineTo(doc.page.width - doc.page.margins.right, doc.y)
    .strokeColor("#ccc")
    .stroke();
  doc.moveDown(0.3);
  if (empty) doc.fontSize(11).fillColor("#666").text(empty).fillColor("#000");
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
