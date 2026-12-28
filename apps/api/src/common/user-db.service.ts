import { countingVersions } from "@familia/copy";
import { assertRestrictedDatabaseUser } from "@familia/observability";
import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { type Prisma, PrismaClient } from "@prisma/client";

import { accountNotReady, accountState } from "../account/account-state";

const { terms, health_data } = countingVersions();

type Tx = Prisma.TransactionClient;

/** Queries that read, and the audit entry that says so. */
export type ReadTx = {
  [M in Uncapitalize<Prisma.ModelName>]: Pick<
    Tx[M],
    Extract<keyof Tx[M], `find${string}` | "count" | "aggregate" | "groupBy">
  >;
} & {
  $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
} & { auditEntry: Pick<Tx["auditEntry"], "createMany"> };

/**
 * All database access for a signed-in user.
 *
 * These methods are the only ways to query. Each opens a transaction and tells
 * Postgres who the user is, and row-level security then limits every query in it
 * to what that user may see. The setting ends with the transaction, so the next
 * request on the same connection starts with no user and sees no rows.
 *
 * - `run` saves. It refuses with 403 `account_not_ready` unless the account is
 *   ready, also if that ended after AuthGuard let the request in.
 * - `runWithAccount` does the same, and may change the person's own row in "User".
 * - `read` only reads, for which AuthGuard's check is enough. It can add audit entries, and
 *   the database refuses raw SQL that saves something.
 * - `snapshot` is `read` with everything as it was at one moment, for answers that must fit
 *   together. In the others, each query sees what was saved until then.
 * - `runForAnyAccount` checks nothing. account-state.test.ts lists its uses.
 * - `asNobody` is for the public emergency card and for visit shares alone. Nobody is signed in,
 *   so row-level security shows no rows at all, and only a function made for that can answer.
 *
 * Keep `fn` short: it holds a connection. Call file storage, queues and email
 * before or after it, never inside. Do not call these methods inside `fn`: pass `tx` on.
 */
@Injectable()
export class UserDbService implements OnModuleInit, OnModuleDestroy {
  // Truly private: nothing outside this class can query without a user.
  readonly #client: PrismaClient;

  constructor(config: ConfigService) {
    this.#client = new PrismaClient({
      datasourceUrl: config.getOrThrow<string>("DATABASE_URL"),
      // Prisma's longer messages quote the query's values, such as health data.
      errorFormat: "minimal",
    });
  }

  /**
   * The account stays ready until this is saved: withdrawing and restricting wait for that.
   * This lock comes before all others, which start in `fn`. `fn` must not change the
   * person's own row in "User": two at once would wait for each other.
   */
  run<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.runForAnyAccount(userId, async (tx) => {
      await requireReady(tx, userId);
      return fn(tx);
    });
  }

  /**
   * `run` for an `fn` that also changes the person's own row in "User". It locks that row for
   * the change at once, so two of them never wait for each other.
   */
  runWithAccount<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.runForAnyAccount(userId, async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
      await requireReady(tx, userId);
      return fn(tx);
    });
  }

  read<T>(userId: string, fn: (tx: ReadTx) => Promise<T>): Promise<T> {
    return this.runForAnyAccount(userId, reading(fn));
  }

  snapshot<T>(userId: string, fn: (tx: ReadTx) => Promise<T>): Promise<T> {
    return this.#transaction(userId, reading(fn), { isolationLevel: "RepeatableRead" });
  }

  async runForAnyAccount<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#transaction(userId, fn, {});
  }

  asNobody<T>(fn: (tx: Pick<Tx, "$queryRaw">) => Promise<T>): Promise<T> {
    return this.#client.$transaction(fn, { maxWait: 10_000 });
  }

  async #transaction<T>(
    userId: string,
    fn: (tx: Tx) => Promise<T>,
    options: { isolationLevel?: Prisma.TransactionIsolationLevel },
  ): Promise<T> {
    if (!userId.trim()) throw new Error("user id required");
    return this.#client.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
        return fn(tx);
      },
      // How long to wait for a free connection. The default for a transaction is
      // 2 seconds; this is what Prisma allows a single query.
      { maxWait: 10_000, ...options },
    );
  }

  async onModuleInit(): Promise<void> {
    await this.#client.$connect();
    await assertRestrictedDatabaseUser("DATABASE_URL", this.#client);
  }

  async onModuleDestroy(): Promise<void> {
    await this.#client.$disconnect();
  }
}

const reading =
  <T>(fn: (tx: ReadTx) => Promise<T>) =>
  async (tx: Tx): Promise<T> => {
    const { reads, failure } = readOnly(tx);
    const result = await fn(reads);
    // Postgres has then undone the audit entries, also if `fn` caught the error.
    const failed = failure();
    if (failed) throw failed.error;
    return result;
  };

/** The account then stays ready until the transaction ends. */
async function requireReady(tx: Tx, userId: string): Promise<void> {
  const [account] = await tx.$queryRaw<{ ready: boolean }[]>`
    SELECT app.lock_my_account_if_ready(${terms}::text[], ${health_data}::text[]) AS ready`;
  if (!account?.ready) throw accountNotReady(await accountState(tx, userId));
}

/**
 * `tx` with a `$queryRaw` that can't save, and no other raw query. The types keep out all
 * other ways. The whole transaction can't be read-only, because reads add audit entries. So
 * it is read-only from a savepoint until that is released. Run one raw query at a time.
 * `failure` tells whether one failed.
 */
function readOnly(tx: Tx): { reads: ReadTx; failure: () => { error: unknown } | null } {
  let failed: { error: unknown } | null = null;
  const $queryRaw: ReadTx["$queryRaw"] = async <T>(
    query: TemplateStringsArray,
    ...values: unknown[]
  ) => {
    try {
      await tx.$executeRaw`SAVEPOINT raw_read`;
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const rows = await tx.$queryRaw<T>(query, ...values);
      await tx.$executeRaw`RELEASE SAVEPOINT raw_read`;
      return rows;
    } catch (error) {
      failed ??= { error };
      throw error;
    }
  };
  const reads = new Proxy<ReadTx>(tx, {
    get: (target, key) => {
      if (key === "$queryRaw") return $queryRaw;
      if (typeof key === "string" && key.startsWith("$"))
        throw new Error(`${key} is not for reads`);
      return Reflect.get(target, key);
    },
  });
  return { reads, failure: () => failed };
}
