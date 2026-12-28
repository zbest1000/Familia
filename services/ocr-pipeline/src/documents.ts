// Database access for the OCR worker.
//
// Every query runs in a transaction that first names the document's owner, and
// row-level security then hides everyone else's documents. The database user
// (WORKER_DATABASE_URL) can reach no other tables.
//
// Every method throws AccountNotReady if the owner's account is not ready. The document then
// waits, and the sweep has it read once the account is.

import { countingVersions } from "@familia/copy";
import { assertRestrictedDatabaseUser } from "@familia/observability";
import { type Prisma, PrismaClient, type VaultDocument } from "@prisma/client";

import { AccountNotReady } from "./errors.js";
import { storable } from "./storable.js";

export type Extraction = {
  kind: string;
  data: Prisma.InputJsonObject;
  modelVersion: string;
  overallConfidence: number;
};

/** `pageCount` is that of the whole document, also when only some pages were read. */
export type Finding = Extraction & { pageCount: number };

/**
 * Only in these states may the worker change a document. In every later one somebody
 * may have seen or accepted what was read, and a second reading must not touch that.
 */
const WAITING = ["ocr_pending", "extraction_unavailable"];

export const isWaiting = (doc: Pick<VaultDocument, "extractionState">): boolean =>
  WAITING.includes(doc.extractionState);

/** A connection can go silent without closing. Prisma waits for ever by default. */
const QUERY_LIMIT_SECONDS = 10;

/**
 * Postgres does not notice a silent connection either, and would keep the document
 * locked. It ends a transaction of ours that waits this long for its next query.
 */
const IDLE_LIMIT = "15s";

const { terms, health_data } = countingVersions();

export type OwnedDocument = { documentId: string; userId: string };

export class DocumentStore {
  private readonly client: PrismaClient;

  constructor(databaseUrl: string | undefined) {
    // Without a URL, Prisma would fall back to DATABASE_URL, the API's own login.
    if (!databaseUrl) throw new Error("WORKER_DATABASE_URL is required");
    this.client = new PrismaClient({
      datasourceUrl: `${databaseUrl}${databaseUrl.includes("?") ? "&" : "?"}socket_timeout=${QUERY_LIMIT_SECONDS}`,
      // Prisma's longer messages quote the query's values, such as scanned text.
      errorFormat: "minimal",
    });
  }

  /** Throws unless row-level security applies to the database user. Call before any other method. */
  async open(): Promise<void> {
    await assertRestrictedDatabaseUser("WORKER_DATABASE_URL", this.client);
  }

  /** Null if the document does not exist or belongs to someone else. */
  find(owned: OwnedDocument): Promise<VaultDocument | null> {
    const { documentId, userId } = owned;
    return this.whileReady(owned, (tx) =>
      tx.vaultDocument.findFirst({ where: { id: documentId, userId } }),
    );
  }

  /** False, and nothing changes, if the document is gone or no longer waits. */
  async markUnavailable(owned: OwnedDocument): Promise<boolean> {
    const { documentId, userId } = owned;
    const { count } = await this.whileReady(owned, (tx) =>
      tx.vaultDocument.updateMany({
        where: { id: documentId, userId, extractionState: { in: WAITING } },
        data: { extractionState: "extraction_unavailable" },
      }),
    );
    return count === 1;
  }

  /** False, and nothing changes, if the document is gone or no longer waits. */
  stageForReview(owned: OwnedDocument, { pageCount, ...found }: Finding): Promise<boolean> {
    const { documentId, userId } = owned;
    // Here, so that nothing the worker writes can miss it.
    const extraction = storable(found);
    return this.whileReady(owned, async (tx) => {
      // First, because it also locks the document: nobody can accept it, and no other
      // worker can save, before this transaction ends.
      const { count } = await tx.vaultDocument.updateMany({
        where: { id: documentId, userId, extractionState: { in: WAITING } },
        data: {
          extractionState: "review_pending",
          extractionConfidence: extraction.overallConfidence,
          pageCount,
        },
      });
      if (count === 0) return false;
      await tx.stagedExtraction.upsert({
        where: { documentId },
        update: extraction,
        create: { documentId, ...extraction },
      });
      return true;
    });
  }

  async close(): Promise<void> {
    await this.client.$disconnect();
  }

  /** The account stays ready until `fn` is saved: withdrawing waits for that, or came first. */
  private async whileReady<T>(
    { documentId, userId }: OwnedDocument,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const done = await this.runAs(userId, async (tx) => {
      const [account] = await tx.$queryRaw<{ ready: boolean }[]>`
        SELECT app.lock_my_account_if_ready(${terms}::text[], ${health_data}::text[]) AS ready`;
      if (account?.ready) return { result: await fn(tx) };
      // Its job ends without having used a try. So it gives back the turn that the sweep
      // gave it, and the sweep finds the document also if it had given it up meanwhile.
      await tx.$executeRaw`
        UPDATE "VaultDocument"
        SET "extractionState" = 'ocr_pending', "requeueCount" = greatest("requeueCount" - 1, 0),
          "updatedAt" = timezone('UTC', now())
        WHERE id = ${documentId} AND "userId" = ${userId}
          AND "extractionState" = ANY (${WAITING})`;
      return null;
    });
    if (!done) throw new AccountNotReady();
    return done.result;
  }

  private runAs<T>(userId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.client.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT set_config('app.current_user_id', ${userId}, true),
               set_config('idle_in_transaction_session_timeout', ${IDLE_LIMIT}, true)`;
      return fn(tx);
    });
  }
}
