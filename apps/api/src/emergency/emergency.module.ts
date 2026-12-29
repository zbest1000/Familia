import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { EmergencyLinksService } from "./emergency-links.service";
import { EmergencyWalletService } from "./emergency-wallet.service";
import { EmergencyController, EmergencyOpenController } from "./emergency.controller";
import { EmergencyService } from "./emergency.service";
import { Wallets } from "./wallet/wallet-settings";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [EmergencyController, EmergencyOpenController],
  providers: [EmergencyService, EmergencyLinksService, EmergencyWalletService, Wallets],
})
export class EmergencyModule {}
