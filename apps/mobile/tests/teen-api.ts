// Teen accounts as the API tells of them, for the tests of their pages. Everyone here is made up.

import { answers } from "./server";

import type { EmergencyView } from "@familia/domain";
import type { Guardians, MyGuardian, MyTeen } from "@familia/sdk";

export const TEEN_TOKEN = "t33N_".repeat(8) + "abc";
export const TEEN_URL = (token: string) => `http://localhost:3001/guardian#${token}`;
export const TEEN_UNTIL = "2027-01-08T10:00:00.000Z";

const YEAR = new Date().getUTCFullYear();
/** For `show`: what makes someone a teen, or an adult. */
export const TEEN = { country: "US", dateOfBirth: `${YEAR - 15}-01-01T00:00:00.000Z` } as const;
export const ADULT = { country: "US", dateOfBirth: `${YEAR - 40}-01-01T00:00:00.000Z` } as const;

export const teen = (some: Partial<MyTeen> = {}): MyTeen => ({
  ...{ id: "t1", firstName: "Annie", lastName: "King", age: 15, relationship: "parent" },
  ...{ confirmedAt: "2026-12-28T10:00:00Z", shares: [] },
  ...some,
});
export const guardian = (some: Partial<MyGuardian> = {}): MyGuardian => ({
  ...{ firstName: "Byron", lastName: "King", relationship: "step_parent" },
  ...{ confirmedAt: "2026-12-28T10:00:00Z", cardOpenedAt: null },
  ...some,
});
type TeenNotice = Guardians["notices"][number];
export const teenNotice = (some: Partial<TeenNotice> = {}): TeenNotice => ({
  ...{ id: "g1", kind: "confirmed", name: "Byron", familyProposed: false },
  ...{ createdAt: "2026-12-30T10:00:00Z", ...some },
});

/** The secret in it is what tests look for, where it must not be. */
export const CARD_OF_TEEN: EmergencyView = {
  ...{ name: "Annie King", birthDate: "2011-03-02", bloodType: "O+", country: "US" },
  allergies: [
    { name: "Penicillin", status: "active", reaction: null, severity: null, source: "manual" },
  ],
  ...{ medications: [], conditions: [] },
  contacts: [{ name: "Mary King", relation: "Aunt", phone: "+1 202 555 0100" }],
  updatedAt: "2026-12-20T10:00:00Z",
} as unknown as EmergencyView;

/** What is there now. A test changes it, and the API answers with it. */
export const has: Guardians & { link: string | null; card: EmergencyView | null } = {
  ...{ guardian: null, teens: [], notices: [], link: null, card: CARD_OF_TEEN },
};

/** All calls about guardians work, and nobody has one. */
export function startTeens(): void {
  Object.assign(has, { guardian: null, teens: [], notices: [], link: null, card: CARD_OF_TEEN });
  answers("GET guardians", () => {
    const { guardian: mine, teens, notices } = has;
    return [200, { guardian: mine, teens, notices }];
  });
  answers("DELETE guardians/notices", () => {
    has.notices = [];
    return [200, {}];
  });
  const linked = () => (has.link ? { url: TEEN_URL(has.link), expiresAt: TEEN_UNTIL } : null);
  answers("GET guardians/invite", () => [200, { link: linked() }]);
  answers("POST guardians/invite", () => {
    has.link = has.link ? "n3W_-".repeat(8) + "xyz" : TEEN_TOKEN;
    return [201, linked()];
  });
  answers("DELETE guardians/invite", () => {
    has.link = null;
    return [200, {}];
  });
  answers("POST guardians/preview", [200, { firstName: "Annie", lastName: "King", age: 15 }]);
  answers("POST guardians/confirm", [200, { id: "t1" }]);
  answers("GET guardians/t1/emergency-card", () => [200, { card: has.card }]);
  answers("DELETE guardians/t1", () => {
    has.teens = has.teens.filter(({ id }) => id !== "t1");
    return [200, {}];
  });
}
