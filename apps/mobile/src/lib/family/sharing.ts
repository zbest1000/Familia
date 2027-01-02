// Whom this person can share with, and what each of them gets now.

import { isNotFound, type Family, type FamilyPerson } from "@familia/sdk";

import { api } from "../api";

import { fullName } from "./family";

import type { SharingChoices } from "@familia/domain";

export type WithMembers = Family & { members: FamilyPerson[] };
export type Reachable = {
  families: WithMembers[];
  /** Everyone in them, once. */
  people: FamilyPerson[];
};

/**
 * The others in a family whom this person can share with and write to. Someone without an age is
 * not among them, and no page says why.
 */
async function membersOf(id: string): Promise<FamilyPerson[]> {
  try {
    const people = await api.familyPeople(id);
    return people.filter(({ state, age }) => state === "member" && age !== null);
  } catch (err) {
    // It ended since the list was made.
    if (isNotFound(err)) return [];
    throw err;
  }
}

export async function loadReachable(): Promise<Reachable> {
  const families = await Promise.all(
    (await api.listFamilies()).map(async (family) => ({
      ...family,
      members: await membersOf(family.id),
    })),
  );
  const everyone = families.flatMap(({ members }) => members);
  const people = [...new Map(everyone.map((person) => [person.userId, person])).values()].sort(
    (a, b) => fullName(a).localeCompare(fullName(b), "en"),
  );
  return { families, people };
}

export type SharingNow = Reachable & { choices: SharingChoices };

export async function loadChoices(): Promise<SharingNow> {
  const [reachable, choices] = await Promise.all([loadReachable(), api.sharingChoices()]);
  return { ...reachable, choices };
}
