import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { ExportsModule } from "../exports/exports.module";

import { DoctorAccessController, DoctorOpenController } from "./doctor-access.controller";
import { DoctorNotesService } from "./doctor-notes.service";
import { DoctorSharesService } from "./doctor-shares.service";

@Module({
  imports: [AuthModule, AuditModule, ExportsModule],
  controllers: [DoctorAccessController, DoctorOpenController],
  providers: [DoctorSharesService, DoctorNotesService],
})
export class DoctorAccessModule {}
