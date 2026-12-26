import { forwardRef, Module } from "@nestjs/common";

import { AuditModule } from "../audit/audit.module";
import { SystemDbModule } from "../common/system-db.module";

import { AuthController } from "./auth.controller";
import { AuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import { CsrfGuard } from "./csrf.guard";
import { FreshAuthController } from "./fresh-auth.controller";
import { FreshAuthGuard } from "./fresh-auth.guard";
import { FreshAuthService } from "./fresh-auth.service";
import { JwtService } from "./jwt.service";
import { OtpService } from "./otp.service";
import { SessionService } from "./session.service";
import { SessionsController } from "./sessions.controller";
import { TotpController, UndoSecondStepController } from "./totp.controller";
import { TotpService } from "./totp.service";
import { WebSessionController } from "./web-session.controller";

@Module({
  imports: [forwardRef(() => AuditModule), SystemDbModule],
  controllers: [
    AuthController,
    WebSessionController,
    SessionsController,
    TotpController,
    UndoSecondStepController,
    FreshAuthController,
  ],
  providers: [
    AuthService,
    JwtService,
    OtpService,
    TotpService,
    SessionService,
    FreshAuthService,
    CsrfGuard,
    AuthGuard,
    FreshAuthGuard,
  ],
  // Everything that AuthGuard and RequireFreshAuth need in the modules that use them.
  exports: [
    AuthService,
    JwtService,
    SessionService,
    FreshAuthService,
    CsrfGuard,
    AuthGuard,
    FreshAuthGuard,
  ],
})
export class AuthModule {}
