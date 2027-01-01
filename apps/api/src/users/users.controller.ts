import { familyEnabled, testersOnly } from "@familia/domain";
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
    const accountState = stateOf(user);
    return {
      // What setting up an account asks for, and who is signed in.
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      dateOfBirth: user.dateOfBirth,
      country: user.country,
      ...(accountState === "ready" && {
        phone: user.phone,
        sexAtBirth: user.sexAtBirth,
        genderIdentity: user.genderIdentity,
        genderDeclined: user.genderDeclined,
        preferredUnits: user.preferredUnits,
        primaryLanguage: user.primaryLanguage,
        timezone: user.timezone,
        // Some records were marked as sensitive for them, and they have not been told yet.
        sensitiveNoticeAt: user.sensitiveNoticeAt,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        deletedAt: user.deletedAt,
      }),
      accountState,
      consents: user.consentRecords.map(
        ({ kind, version, acceptedAt, withdrawnAt }): AccountConsent => ({
          kind: consentKind(kind),
          version,
          acceptedAt: acceptedAt.toISOString(),
          withdrawnAt: withdrawnAt?.toISOString() ?? null,
        }),
      ),
      // The phone app has no settings of its own for this.
      familyEnabled: familyEnabled(process.env.FAMILY_ENABLED),
      // Whether it may show what no doctor has reviewed yet.
      testersOnly: testersOnly(process.env.TESTERS_ONLY),
    };
  }
}
