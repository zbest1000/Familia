// What the widgets and Siri get, made from what the API said. Rules only: nothing here asks, keeps
// or reads anything. See section 4 of docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.

import {
  dayOfDose,
  doseTimeAt,
  GLANCE_ALLERGY_DAYS,
  GLANCE_FRESH_HOURS,
  momentOf,
  MOST_GLANCE_TIMES,
  type CheckIn,
  type ComingDoses,
  type EmergencyView,
  type Glance,
  type GlanceDoses,
  type GlanceHead,
} from "@familia/domain";

import { datesIn } from "../me/dates";

const HOUR = 60 * 60 * 1000;
const later = (from: Date, hours: number) => new Date(from.getTime() + hours * HOUR).toISOString();

export type Asked = {
  turn: string;
  /** When the API was asked. All that is old one day counts from here. */
  at: Date;
  /** Of the phone then, and what the doses were asked for. */
  timeZone: string;
};

export const headOf = ({ turn, at, timeZone }: Asked): GlanceHead => ({
  v: 1,
  turn,
  writtenAt: at.toISOString(),
  freshUntil: later(at, GLANCE_FRESH_HOURS),
  timeZone,
});

type Time = GlanceDoses["times"][number];

/** All doses of one time are one. Of yesterday only what is still open, and all from today on. */
function timesOf({ now, doses }: ComingDoses): Time[] {
  const today = dayOfDose(now);
  const byTime = new Map<string, ComingDoses["doses"]>();
  for (const dose of doses) byTime.set(dose.at, [...(byTime.get(dose.at) ?? []), dose]);
  return [...byTime]
    .map(([at, all]): Time => {
      const said = new Set(
        all.flatMap(({ state }) => (state === "taken" || state === "skipped" ? [state] : [])),
      );
      return {
        at,
        all: all.length,
        open: all.flatMap(({ state, medicationId }) => (state === "open" ? [medicationId] : [])),
        said: said.size > 1 ? "mixed" : ([...said][0] ?? null),
      };
    })
    .filter(({ at, open }) => dayOfDose(at) >= today || open.length > 0)
    .sort((a, b) => (a.at < b.at ? -1 : 1));
}

/**
 * If there are more times than fit, whole days are left out from the end, and the file is old where
 * the last whole day ends. Null if not even today fits: then nothing of it is shown.
 */
function onlyWholeDays(
  coming: ComingDoses,
  head: GlanceHead,
): { times: Time[]; freshUntil: string } | null {
  let times = timesOf(coming);
  let { freshUntil } = head;
  while (times.length > MOST_GLANCE_TIMES) {
    const last = dayOfDose(times.at(-1)?.at ?? coming.now);
    if (last <= dayOfDose(coming.now)) return null;
    times = times.filter(({ at }) => dayOfDose(at) < last);
    const ends = momentOf(`${last}T00:00`, head.timeZone).at;
    if (ends < freshUntil) freshUntil = ends;
  }
  return { times, freshUntil };
}

/** The doses that can be marked with Siri, by the IDs of their medicines and without names. */
export function makeDoses(asked: Asked, coming: ComingDoses): GlanceDoses | null {
  const head = headOf(asked);
  const found = onlyWholeDays(coming, head);
  return found && { ...head, ...found, hasTimes: coming.hasTimes };
}

/** The allergies on the card. They are named only if every one of them may be. */
export function makeAllergies(
  { at }: Pick<Asked, "at">,
  { card, hasSensitiveAllergy }: { card: EmergencyView; hasSensitiveAllergy: boolean },
): NonNullable<Glance["allergies"]> {
  const { allergies, updatedAt, country } = card;
  const mayBeNamed = !hasSensitiveAllergy && allergies.every(({ status }) => status === "active");
  const { day, shortDay } = datesIn(country);
  return {
    names: mayBeNamed ? allergies.map(({ name }) => name) : null,
    count: allergies.length,
    updatedInWords: day(updatedAt),
    updatedShort: shortDay(updatedAt),
    until: later(at, GLANCE_ALLERGY_DAYS * 24),
  };
}

/** Each part only if it is given, so only if its switch is on. */
export function makeGlance(
  asked: Asked,
  {
    coming,
    lastCheckIn,
    allergies,
  }: {
    coming?: ComingDoses | undefined;
    /** Null if they never did one. */
    lastCheckIn?: CheckIn | null | undefined;
    allergies?: Glance["allergies"];
  },
): Glance {
  const head = headOf(asked);
  const found = coming && onlyWholeDays(coming, head);
  const { timeZone, at } = asked;
  const savedAt = lastCheckIn ? doseTimeAt(new Date(lastCheckIn.scoredAt), timeZone) : null;
  const isToday = savedAt !== null && dayOfDose(savedAt) === dayOfDose(doseTimeAt(at, timeZone));
  return {
    ...head,
    ...(coming &&
      found && {
        freshUntil: found.freshUntil,
        nextDose: {
          hasTimes: coming.hasTimes,
          times: found.times.map(({ at, all, open }) => ({ at, all, open: open.length })),
        },
      }),
    ...(lastCheckIn !== undefined && { checkIn: { savedAt: isToday ? savedAt : null } }),
    ...(allergies && { allergies }),
  };
}
