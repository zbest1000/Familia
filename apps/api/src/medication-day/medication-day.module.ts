import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { MedicationDayController } from "./medication-day.controller";
import { MedicationDayService } from "./medication-day.service";

/** Dose times, what was taken, and refills. It sends nothing to anyone. */
@Module({
  imports: [AuthModule, AuditModule],
  controllers: [MedicationDayController],
  providers: [MedicationDayService],
})
export class MedicationDayModule {}
