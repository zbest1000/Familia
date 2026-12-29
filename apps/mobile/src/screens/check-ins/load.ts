import { type CheckIn, daysBefore } from "@familia/domain";

import { api } from "../../lib/api";

/** As many as the API gives in one answer. */
const AT_ONCE = 200;

/** Two calendar days, as "2026-12-28". Both are in it. */
export type Period = { first: string; last: string };

const two = (number: number) => String(number).padStart(2, "0");

/** The calendar day of a moment where the phone is, as "2026-12-28". */
export function dayOf(moment: string | Date): string {
  const at = new Date(moment);
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** When a calendar day begins here. */
const beginOf = (day: string): Date => new Date(`${day}T00:00:00`);

/** The newest ones first, until there are at least `most` of them or no more. */
async function loadUntil(
  most: number,
  { from, until }: { from?: string; until?: string },
): Promise<CheckIn[]> {
  const limit = Math.min(AT_ONCE, most);
  const all = new Map<string, CheckIn>();
  let last = until;
  for (;;) {
    const period = { ...(from && { from }), ...(last && { until: last }) };
    const found = await api.listCheckIns(limit, period);
    const before = all.size;
    for (const one of found) all.set(one.id, one);
    const oldest = found.at(-1);
    const isEnd = !oldest || found.length < limit || all.size === before;
    if (isEnd || all.size >= most) return [...all.values()];
    // With that one again, because another can be of the same moment.
    last = oldest.scoredAt;
  }
}

/** The newest `count`, and whether there are older ones. */
export async function loadNewest(count: number): Promise<{ some: CheckIn[]; hasMore: boolean }> {
  const found = await loadUntil(count + 1, {});
  return { some: found.slice(0, count), hasMore: found.length > count };
}

/** All of a period. */
export const loadPeriod = ({ first, last }: Period): Promise<CheckIn[]> =>
  loadUntil(Infinity, {
    from: beginOf(first).toISOString(),
    until: new Date(beginOf(daysBefore(last, -1)).getTime() - 1).toISOString(),
  });
