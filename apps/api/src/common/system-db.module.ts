import { Module } from "@nestjs/common";

import { SystemDbService } from "./system-db.service";

// Not global, unlike PrismaModule: only a module that imports this one can use
// the sign-in connection.
@Module({
  providers: [SystemDbService],
  exports: [SystemDbService],
})
export class SystemDbModule {}
