import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";
import { CheckupsModule } from "../checkups/checkups.module";

import { ReminderMailService } from "./reminder-mail.service";
import { ReminderTimesService } from "./reminder-times.service";
import { RemindersController } from "./reminders.controller";
import { RemindersService } from "./reminders.service";

/** Reminders to walk, to drink water, of a dose and more, and their emails. */
@Module({
  imports: [AuthModule, AuditModule, CheckupsModule],
  controllers: [RemindersController],
  providers: [RemindersService, ReminderTimesService, ReminderMailService],
})
export class RemindersModule {}
