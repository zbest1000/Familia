import { Module } from "@nestjs/common";

import { AccountModule } from "../account/account.module";
import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { NotifierModule } from "../notifier/notifier.module";

import { AlertsController } from "./alerts.controller";
import { AlertsService } from "./alerts.service";
import {
  FamiliesController,
  FamilyConsentController,
  NoticesController,
} from "./families.controller";
import { FamiliesService } from "./families.service";
import { FamilyLinksService } from "./family-links.service";
import { FamilyController } from "./family.controller";
import { FamilyService } from "./family.service";

@Module({
  imports: [AuthModule, AccountModule, AuditModule, NotifierModule],
  controllers: [
    FamilyController,
    AlertsController,
    FamiliesController,
    NoticesController,
    FamilyConsentController,
  ],
  providers: [FamilyService, AlertsService, FamiliesService, FamilyLinksService],
  exports: [FamilyService, AlertsService],
})
export class FamilyModule {}
