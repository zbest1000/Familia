import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { GuardiansController } from "./guardians.controller";
import { GuardiansService } from "./guardians.service";

/** Teen accounts and their guardians. There also while family features are off. */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [GuardiansController],
  providers: [GuardiansService],
})
export class GuardianModule {}
