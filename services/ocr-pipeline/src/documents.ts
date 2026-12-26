// Database access for the OCR worker.
//
// Every query runs in a transaction that first names the document's owner, and
// row-level security then hides everyone else's documents. The database user
// (WORKER_DATABASE_URL) can reach no other tables.

import { assertRestrictedDatabaseUser } from "@familia/observability";
import { type Prisma, PrismaClient, type VaultDocument } from "@prisma/client";

import { storable } from "./storable.js";

export type Extraction = {
  kind: string;
  data: Prisma.InputJsonObject;
  modelVersion: string;
  overallConfidence: number;
};

export type OwnedDocument = { documentId: string; userId: string };

export class DocumentStore {
  private readonly client: PrismaClient;

  constructor(databaseUrl: string | undefined) {
    // Without a URL, Prisma would fall back to DATABASE_URL, the API's own login.
    if (!databaseUrl) throw new Error("WORKER_DATABASE_URL is required");
    this.client = new PrismaClient({
      datasourceUrl: databaseUrl,
      // Prisma's longer messages quote the query's values, such as scanned text.
      errorFormat: "minimal",
    });
  }

  /** Throws unless row-level security applies to the database user. Call before any other method. */
  async open(): Promise<void> {
    await assertRestrictedDatabaseUser("WORKER_DATABASE_URL", this.client);
  }

  /** Null if the document does not exist or belongs to someone else. */
  find({ documentId, userId }: OwnedDocument): Promise<VaultDocument | null> {
    return this.runAs(userId, (tx) =>
      tx.vaultDocument.findFirst({ where: { id: documentId, userId } }),
    );
  }

  /** Does nothing if the document is gone, or if its text was saved after all. */
  async markUnavailable({ documentId, userId }: OwnedDocument): Promise<void> {
    await this.runAs(userId, (tx) =>
      tx.vaultDocument.updateMany({
        where: { id: documentId, userId, extractionState: "ocr_pending" },
        data: { extractionState: "extraction_unavailable" },
      }),
    );
  }

  async stageForReview({ documentId, userId }: OwnedDocument, found: Extraction): Promise<void> {
    // Here, so that nothing the worker writes can miss it.
    const extraction = storable(found);
    await this.runAs(userId, async (tx) => {
      await tx.stagedExtraction.upsert({
        where: { documentId },
        update: extraction,
        create: { documentId, ...extraction },
      });
      await tx.vaultDocument.update({
        where: { id: documentId, userId },
        data: {
          extractionState: "review_pending",
          extractionConfidence: extraction.overallConfidence,
        },
      });
    });
  }

  async close(): Promise<void> {
    await this.client.$disconnect();
  }

  private runAs<T>(userId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.client.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
      return fn(tx);
    });
  }
}
