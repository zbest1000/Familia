import { Injectable } from "@nestjs/common";

import { ACCOUNT_STATE_FIELDS } from "../account/account-state";
import { UserDbService } from "../common/user-db.service";

import type { Prisma } from "@prisma/client";

/** Why an account is restricted is for its state only. Don't send it. */
const SELECT = {
  ...ACCOUNT_STATE_FIELDS,
  id: true,
  email: true,
  phone: true,
  firstName: true,
  lastName: true,
  sexAtBirth: true,
  genderIdentity: true,
  genderDeclined: true,
  preferredUnits: true,
  primaryLanguage: true,
  timezone: true,
  sensitiveNoticeAt: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  consentRecords: {
    select: { kind: true, version: true, acceptedAt: true, withdrawnAt: true },
    orderBy: { acceptedAt: "asc" },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly db: UserDbService) {}

  async findById(id: string) {
    return this.db.runForAnyAccount(id, (tx) =>
      tx.user.findUnique({ where: { id }, select: SELECT }),
    );
  }
}
