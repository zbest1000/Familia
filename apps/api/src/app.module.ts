import { familyEnabled } from "@familia/domain";
import { type DynamicModule, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";

import { AccountModule } from "./account/account.module";
import { AuditModule } from "./audit/audit.module";
import { AuthModule } from "./auth/auth.module";
import { CareTeamModule } from "./care-team/care-team.module";
import { CheckupsModule } from "./checkups/checkups.module";
import { PrismaModule } from "./common/prisma.module";
import { ClientAddressThrottlerGuard, GENERAL_RATE_LIMIT } from "./common/throttler.guard";
import { ConnectModule } from "./connect/connect.module";
import { ConsentModule } from "./consent/consent.module";
import { CycleModule } from "./cycle/cycle.module";
import { DoctorAccessModule } from "./doctor-access/doctor-access.module";
import { EmailModule } from "./email/email.module";
import { EmergencyModule } from "./emergency/emergency.module";
import { ExportsModule } from "./exports/exports.module";
import { FamilyModule } from "./family/family.module";
import { GuardianModule } from "./guardian/guardian.module";
import { HealthModule } from "./health/health.module";
import { HealthProfileModule } from "./health-profile/health-profile.module";
import { HealthRecordsModule } from "./health-records/health-records.module";
import { InsuranceModule } from "./insurance/insurance.module";
import { MeasurementsModule } from "./measurements/measurements.module";
import { MedicationDayModule } from "./medication-day/medication-day.module";
import { PregnancyModule } from "./pregnancy/pregnancy.module";
import { RemindersModule } from "./reminders/reminders.module";
import { StorageModule } from "./storage/storage.module";
import { SweepModule } from "./sweep/sweep.module";
import { UsersModule } from "./users/users.module";
import { VaultModule } from "./vault/vault.module";
import { WearablesModule } from "./wearables/wearables.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),
    ThrottlerModule.forRoot([GENERAL_RATE_LIMIT]),
    PrismaModule,
    EmailModule,
    HealthModule,
    AuthModule,
    UsersModule,
    AccountModule,
    ConsentModule,
    HealthRecordsModule,
    HealthProfileModule,
    AuditModule,
    ExportsModule,
    StorageModule,
    VaultModule,
    SweepModule,
    WearablesModule,
    CycleModule,
    MeasurementsModule,
    MedicationDayModule,
    CareTeamModule,
    InsuranceModule,
    CheckupsModule,
    PregnancyModule,
    EmergencyModule,
    ConnectModule,
    RemindersModule,
    GuardianModule,
    DoctorAccessModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ClientAddressThrottlerGuard,
    },
  ],
})
export class AppModule {
  /**
   * The modules above, and those that the settings turn on. By now ConfigModule
   * has added the .env file to process.env.
   */
  static forEnvironment(): DynamicModule {
    return {
      module: AppModule,
      imports: familyEnabled(process.env.FAMILY_ENABLED) ? [FamilyModule] : [],
    };
  }
}
