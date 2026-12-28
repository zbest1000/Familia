import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { CareTeamController } from "./care-team.controller";
import { CareTeamService } from "./care-team.service";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [CareTeamController],
  providers: [CareTeamService],
})
export class CareTeamModule {}
