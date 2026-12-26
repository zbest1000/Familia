import { assertRestrictedDatabaseUser } from "@familia/observability";
import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { type Prisma, PrismaClient } from "@prisma/client";

/**
 * All database access for a signed-in user.
 *
 * `run` is the only way to query. It opens a transaction and tells Postgres who
 * the user is, and row-level security then limits every query in it to what
 * that user may see. The setting ends with the transaction, so the next request
 * on the same connection starts with no user and sees no rows.
 *
 * Keep `fn` short: it holds a connection. Call file storage, queues and email
 * before or after it, never inside. Do not call `run` inside `fn`: pass `tx` on.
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

  async run<T>(userId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    if (!userId.trim()) throw new Error("user id required");
    return this.#client.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
        return fn(tx);
      },
      // How long to wait for a free connection. The default for a transaction is
      // 2 seconds; this is what Prisma allows a single query.
      { maxWait: 10_000 },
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
