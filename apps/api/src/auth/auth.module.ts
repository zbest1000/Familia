import { forwardRef, Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { SystemDbModule } from "../common/system-db.module";

import { AuthController } from "./auth.controller";
import { AuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import { CsrfGuard } from "./csrf.guard";
import { JwtService } from "./jwt.service";
import { OtpService } from "./otp.service";
import { SessionService } from "./session.service";
import { SessionsController } from "./sessions.controller";
import { WebSessionController } from "./web-session.controller";

@Module({
  imports: [forwardRef(() => AuditModule), SystemDbModule],
  controllers: [AuthController, WebSessionController, SessionsController],
  providers: [AuthService, JwtService, OtpService, SessionService, CsrfGuard, AuthGuard],
  // Everything that AuthGuard needs in the modules that use it.
  exports: [AuthService, JwtService, SessionService, CsrfGuard, AuthGuard],
})
export class AuthModule {}
