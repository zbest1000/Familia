import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { ConsentModule } from "../consent/consent.module";

import { AllergiesController } from "./allergies.controller";
import { AllergiesService } from "./allergies.service";
import { CheckInsController } from "./check-ins.controller";
import { CheckInsService } from "./check-ins.service";
import { ConditionsController } from "./conditions.controller";
import { ConditionsService } from "./conditions.service";
import { ImmunizationsController } from "./immunizations.controller";
import { ImmunizationsService } from "./immunizations.service";
import { LabResultsController } from "./lab-results.controller";
import { LabResultsService } from "./lab-results.service";
import { MedicationsController } from "./medications.controller";
import { MedicationsService } from "./medications.service";
import { VisitsController } from "./visits.controller";
import { VisitsService } from "./visits.service";

@Module({
  imports: [AuthModule, AuditModule, ConsentModule],
  controllers: [
    MedicationsController,
    ConditionsController,
    AllergiesController,
    ImmunizationsController,
    VisitsController,
    CheckInsController,
    LabResultsController,
  ],
  providers: [
    MedicationsService,
    ConditionsService,
    AllergiesService,
    ImmunizationsService,
    VisitsService,
    CheckInsService,
    LabResultsService,
  ],
  exports: [MedicationsService, ConditionsService, CheckInsService],
})
export class HealthRecordsModule {}
