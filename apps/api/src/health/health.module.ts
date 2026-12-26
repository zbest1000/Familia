import { Module } from "@nestjs/common";

import { SystemDbModule } from "../common/system-db.module";

import { HealthController } from "./health.controller";

@Module({
  imports: [SystemDbModule],
  controllers: [HealthController],
})
export class HealthModule {}
