import { familyEnabled } from "@familia/domain";
import { Controller, Get, NotFoundException, UseGuards } from "@nestjs/common";

import { consentKind, stateOf } from "../account/account-state";
import { AllowUnfinished } from "../account/allow-unfinished.decorator";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { PersonMayBeUnknown } from "../auth/page-person";

import { UsersService } from "./users.service";

import type { RequestUser } from "../auth/auth.types";
import type { AccountConsent } from "@familia/domain";

@UseGuards(AuthGuard)
@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @AllowUnfinished()
  @PersonMayBeUnknown()
  @Get("me")
  async me(@CurrentUser() me: RequestUser) {
    const user = await this.users.findById(me.userId);
    if (!user) throw new NotFoundException();
    // Don't return passwordHash even though it's currently always null.
    // Nor why an account is restricted: the state says that it is.
    const {
      passwordHash: _passwordHash,
      restrictedReason: _restrictedReason,
      consentRecords,
      ...rest
    } = user;
    return {
      ...rest,
      accountState: stateOf(user),
      consents: consentRecords.map(
        ({ kind, version, acceptedAt, withdrawnAt }): AccountConsent => ({
          kind: consentKind(kind),
          version,
          acceptedAt: acceptedAt.toISOString(),
          withdrawnAt: withdrawnAt?.toISOString() ?? null,
        }),
      ),
      // The phone app has no settings of its own for this.
      familyEnabled: familyEnabled(process.env.FAMILY_ENABLED),
    };
  }
}
