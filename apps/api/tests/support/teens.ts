import type { PrismaClient } from "@prisma/client";

/** The birth date of someone who is this many years old, by a few months. */
export function bornYearsAgo(years: number): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth() - 4, 15));
}

/** The guardian confirmed the account of someone who is 15. Returns the link's ID. */
export async function confirmTeen(
  owner: PrismaClient,
  teenUserId: string,
  guardianUserId: string,
): Promise<string> {
  await owner.user.update({ where: { id: teenUserId }, data: { dateOfBirth: bornYearsAgo(15) } });
  const said = { relationship: "parent", statement: "test" };
  return (await owner.guardianLink.create({ data: { teenUserId, guardianUserId, ...said } })).id;
}
