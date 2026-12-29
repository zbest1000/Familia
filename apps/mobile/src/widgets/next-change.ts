import {
  addDays,
  dayOfDose,
  doseTimeAt,
  isUpToDate,
  momentOf,
  NOW_MINUTES,
  type Glance,
} from "@familia/domain";

/** A moment later: until then, all of it still counts. */
const AFTER_MS = 1000;

/**
 * When the widgets say something else than now, without any news: a dose time comes, or was an hour
 * ago, the day ends, or something is too old. Null if nothing changes by itself.
 */
export function nextChange(glance: Glance | null, now: Date, zone: string): Date | null {
  if (!glance) return null;
  const { nextDose, checkIn, allergies, freshUntil } = glance;
  const times: number[] = [];
  if ((nextDose || checkIn) && isUpToDate(glance, now, zone)) {
    times.push(Date.parse(freshUntil) + AFTER_MS);
    const tomorrow = addDays(dayOfDose(doseTimeAt(now, zone)), 1);
    times.push(Date.parse(momentOf(`${tomorrow}T00:00`, zone).at));
    for (const { at } of nextDose?.times ?? []) {
      const comes = Date.parse(momentOf(at, zone).at);
      times.push(comes, comes + NOW_MINUTES * 60_000);
    }
  }
  if (allergies) times.push(Date.parse(allergies.until) + AFTER_MS);
  const ahead = times.filter((time) => time > now.getTime());
  return ahead.length > 0 ? new Date(Math.min(...ahead)) : null;
}
