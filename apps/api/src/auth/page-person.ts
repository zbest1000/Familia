// Who a page of the website was opened for.
//
// All tabs of a browser share one session cookie. When someone else signs in, in
// another tab, a page that is still open sends their cookie with what the first person
// typed. So each request of the site names the person its page was opened for, and with
// a cookie the API refuses a request that names someone else, or nobody.
//
// This does not prove who is asking: the cookie does that.

import {
  BadRequestException,
  ConflictException,
  type CustomDecorator,
  SetMetadata,
} from "@nestjs/common";

import type { Request } from "express";

/** Also in packages/sdk, which sends it. */
const PERSON_HEADER = "x-familia-person";

export const PERSON_MAY_BE_UNKNOWN = "personMayBeUnknown";

/**
 * For a route behind AuthGuard that tells a new page whose session this is. Every other
 * route must be told. Tested over all routes in web-session.test.ts.
 */
export const PersonMayBeUnknown = (): CustomDecorator => SetMetadata(PERSON_MAY_BE_UNKNOWN, true);

/** `userId` is the person whose session the cookie belongs to. */
export function checkPagePerson(req: Request, userId: string, mayBeUnknown: boolean): void {
  const person = req.get(PERSON_HEADER);
  if (!person) {
    if (mayBeUnknown) return;
    throw new BadRequestException({ error: "person_required" });
  }
  if (person !== userId) throw new ConflictException({ error: "other_person" });
}
