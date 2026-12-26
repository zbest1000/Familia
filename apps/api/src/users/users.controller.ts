import { familyEnabled } from "@familia/domain";
import { Controller, Get, NotFoundException, UseGuards } from "@nestjs/common";

import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import { PersonMayBeUnknown } from "../auth/page-person";

import { UsersService } from "./users.service";

import type { RequestUser } from "../auth/auth.types";

@UseGuards(AuthGuard)
@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @PersonMayBeUnknown()
  @Get("me")
  async me(@CurrentUser() me: RequestUser) {
    const user = await this.users.findById(me.userId);
    if (!user) throw new NotFoundException();
    // Don't return passwordHash even though it's currently always null.
    const { passwordHash: _passwordHash, ...rest } = user;
    // The phone app has no settings of its own for this.
    return { ...rest, familyEnabled: familyEnabled(process.env.FAMILY_ENABLED) };
  }
}
