import { Global, Module } from "@nestjs/common";

import { UserDbService } from "./user-db.service";

@Global()
@Module({
  providers: [UserDbService],
  exports: [UserDbService],
})
export class PrismaModule {}
