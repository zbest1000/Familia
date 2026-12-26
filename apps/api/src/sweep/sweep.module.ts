import { Module } from "@nestjs/common";

import { SystemDbModule } from "../common/system-db.module";
import { NotifierModule } from "../notifier/notifier.module";

import { DocumentSweepService } from "./document-sweep.service";

@Module({
  imports: [SystemDbModule, NotifierModule],
  providers: [DocumentSweepService],
})
export class SweepModule {}
