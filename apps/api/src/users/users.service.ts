import { Injectable } from "@nestjs/common";

import { UserDbService } from "../common/user-db.service";

@Injectable()
export class UsersService {
  constructor(private readonly db: UserDbService) {}

  async findById(id: string) {
    return this.db.run(id, (tx) =>
      tx.user.findUnique({
        where: { id },
        include: { consentRecords: { orderBy: { acceptedAt: "asc" } } },
      }),
    );
  }
}
