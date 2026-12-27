import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { FamilyHistoryController } from "./family-history.controller";
import { FamilyHistoryService } from "./family-history.service";
import { HealthProfileController } from "./health-profile.controller";
import { HealthProfileService } from "./health-profile.service";

/** What a person says about their health that is not a record. */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [HealthProfileController, FamilyHistoryController],
  providers: [HealthProfileService, FamilyHistoryService],
})
export class HealthProfileModule {}
