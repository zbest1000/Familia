import { assertRestrictedDatabaseUser } from "@familia/observability";
import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaClient } from "@prisma/client";

/**
 * Database access before a user is known: sign-up, sign-in, sessions and the
 * readiness check. It is not limited to one user, so its database role can only
 * reach accounts, sessions and sign-in codes, never health data.
 *
 * The sweep, which works for nobody in particular, uses it too. It gets the IDs of
 * documents that wait, through functions in the database that show nothing else.
 *
 * Only `auth/`, `health/` and `sweep/` may use it. Everything else uses UserDbService.
 */
@Injectable()
export class SystemDbService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: ConfigService) {
    super({
      datasourceUrl: config.getOrThrow<string>("SYSTEM_DATABASE_URL"),
      // Prisma's longer messages quote the query's values, such as email addresses.
      errorFormat: "minimal",
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    await assertRestrictedDatabaseUser("SYSTEM_DATABASE_URL", this);
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
