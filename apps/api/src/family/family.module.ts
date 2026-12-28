import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { NotifierModule } from "../notifier/notifier.module";

import { AlertsController } from "./alerts.controller";
import { AlertsService } from "./alerts.service";
import { BlocksController } from "./blocks.controller";
import { FamiliesController, NoticesController } from "./families.controller";
import { FamiliesService } from "./families.service";
import { FamilyLinksService } from "./family-links.service";
import { FamilyController } from "./family.controller";
import { FamilyService } from "./family.service";
import { FamilyTreeController, PeopleController } from "./people.controller";
import { PeopleService } from "./people.service";
import { SharingController } from "./sharing.controller";
import { SharingService } from "./sharing.service";

@Module({
  imports: [AuthModule, AuditModule, NotifierModule],
  controllers: [
    FamilyController,
    AlertsController,
    FamiliesController,
    PeopleController,
    BlocksController,
    NoticesController,
    FamilyTreeController,
    SharingController,
  ],
  providers: [
    FamilyService,
    AlertsService,
    FamiliesService,
    FamilyLinksService,
    PeopleService,
    SharingService,
  ],
  exports: [FamilyService, AlertsService],
})
export class FamilyModule {}
