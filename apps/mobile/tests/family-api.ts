// Families as the API tells of them, for the tests of their pages. Everyone here is made up.

import { answers } from "./server";

import type { Family, FamilyPerson, JoinRequest, Notice } from "@familia/sdk";

export const TOKEN = "aB3_-".repeat(8) + "xyz";
export const URL_OF = (token: string) => `http://localhost:3001/join#${token}`;

export const family = (some: Partial<Family> = {}): Family => ({
  ...{ id: "f1", name: "The Lovelaces", isCreator: false, creatorFirstName: "Byron" },
  ...{ openRequests: null, offerId: null, offeredToUserId: null },
  ...some,
});
export const person = (some: Partial<FamilyPerson> = {}): FamilyPerson => ({
  ...{ userId: "u1", firstName: "Byron", lastName: "King", age: 61, state: "member" },
  ...some,
});
export const request = (some: Partial<JoinRequest> = {}): JoinRequest => ({
  ...{ id: "r1", firstName: "Mary", lastName: "Somer", age: 34, iBlockedThem: false },
  ...some,
});
export const notice = (some: Partial<Notice>): Notice =>
  ({
    ...{ id: "n1", kind: "joined", familyId: "f1", createdAt: "2026-12-30T10:00:00Z" },
    ...{ seenAt: null, ...some },
  }) as Notice;

/** What is there now. A test changes it, and the API answers with it. */
export const now = {
  families: [] as Family[],
  people: [] as FamilyPerson[],
  requests: [] as JoinRequest[],
  link: null as string | null,
  notices: [] as Notice[],
  alerts: { unread: 0, urgent: false },
  asked: [] as { id: string; familyName: string; expiresAt: string }[],
  proposed: [] as object[],
};

const NOTHING: [number, unknown] = [200, {}];
export const MISSING: [number, unknown] = [404, { error: "not_found" }];
export const refusal = (error: string, status = 409): [number, unknown] => [status, { error }];
export const UNTIL = "2027-01-08T10:00:00.000Z";

/** All calls about families work, and nobody has any. */
export function startFamilies(): void {
  Object.assign(now, { families: [], people: [], requests: [], link: null, notices: [] });
  Object.assign(now, { alerts: { unread: 0, urgent: false }, asked: [], proposed: [] });
  answers("GET families", () => [200, now.families]);
  answers("GET families/f1/people", () => [200, now.people]);
  answers("GET families/f1/requests", () => [200, now.requests]);
  answers("GET families/f1/link", () =>
    now.link ? [200, { url: URL_OF(now.link), expiresAt: UNTIL }] : MISSING,
  );
  answers("POST families/f1/link", () => {
    now.link = "n3W_-".repeat(8) + "xyz";
    return [201, { url: URL_OF(now.link), expiresAt: UNTIL }];
  });
  answers("DELETE families/f1/link", () => {
    now.link = null;
    return NOTHING;
  });
  answers("GET families/requests/mine", () => [200, now.asked]);
  answers("GET families/proposed", () => [200, now.proposed]);
  answers("GET notices", () => [200, { unseen: now.notices.length, notices: now.notices }]);
  answers("GET family/alerts/unread", () => [200, now.alerts]);
  for (const id of ["n1", "n2", "n3"]) {
    answers(`POST notices/${id}/seen`, () => {
      now.notices = now.notices.filter((one) => one.id !== id);
      return NOTHING;
    });
  }
}
