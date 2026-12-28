import { Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { AuthModule } from "../auth/auth.module";

import { CheckService } from "./check.service";
import { ConnectController } from "./connect.controller";
import { ConnectionsService } from "./connections.service";
import { ImportService } from "./import.service";
import { ConnectSystems } from "./systems";

@Module({
  imports: [AuthModule, AuditModule],
  controllers: [ConnectController],
  providers: [ConnectSystems, ConnectionsService, ImportService, CheckService],
})
export class ConnectModule {}
