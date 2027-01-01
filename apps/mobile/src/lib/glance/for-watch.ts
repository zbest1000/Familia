// What the watch gets, made from what the API said. Rules only: nothing here asks, keeps or sends
// anything. watch.ts does. See sections 4 and 5.4 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.

import { doseOf, t, type CopyKey } from "@familia/copy";
import {
  CountryCode,
  emergencyNumber,
  shownName,
  toDial,
  type ComingDoses,
  type EmergencyView,
  type ForWatch,
  type GlanceSettled,
  type GlanceWhose,
  type WatchCard,
} from "@familia/domain";

import { isSevere, originOf, severityOf, statusOf } from "../me/card-words";
import { countryName } from "../me/countries";
import { datesIn } from "../me/dates";
import { isTestVersion } from "../me/test-version";
import { inOneLine } from "../one-line";

import { makeDoses, makeGlance, type Asked } from "./make";

import type { SwitchName } from "./switches";

/** What a state says about them. watch.ts adds its number and the results. */
export type WatchState = Pick<ForWatch, "turn" | "owner" | "doses" | "face" | "card">;

/** Nobody is signed in: everything goes from the watch. */
export const NOBODY: WatchState = {
  turn: null,
  owner: null,
  doses: null,
  face: null,
  card: { is: "remove" },
};

/** The times of the watch face: what the widget of the next dose has, without the IDs. */
function makeFace(asked: Asked, coming: ComingDoses): ForWatch["face"] {
  const { nextDose, checkIn: _, allergies: __, ...head } = makeGlance(asked, { coming });
  return nextDose ? { ...head, ...nextDose } : null;
}

/**
 * `before`: the state from before, for what has no answer now: it stays until it is too old. If only
 * the card can't be loaded, the watch keeps the one that it has.
 */
export function makeState(
  { turn, owner }: GlanceWhose,
  on: ReadonlySet<SwitchName>,
  before: WatchState | null,
  {
    asked,
    coming,
    cardAt,
  }: {
    asked?: Asked;
    coming?: ComingDoses | undefined;
    /** `updatedAt` of the card, null if there is none, undefined if nobody knows now. */
    cardAt?: string | null | undefined;
  } = {},
): WatchState {
  const old = before?.turn === turn ? before : null;
  const news = asked && coming ? { asked, coming } : null;
  const card = (): WatchState["card"] => {
    if (cardAt === null) return { is: "none" };
    if (on.has("watchCard")) {
      if (cardAt !== undefined) return { is: "keep", updatedAt: cardAt };
      return old?.card.is === "keep" ? old.card : { is: "remove" };
    }
    return cardAt === undefined && old?.card.is === "none" ? old.card : { is: "remove" };
  };
  return {
    turn,
    owner,
    doses: !on.has("watchDoses")
      ? null
      : news
        ? makeDoses(news.asked, news.coming)
        : (old?.doses ?? null),
    face: !on.has("watchFace")
      ? null
      : news
        ? makeFace(news.asked, news.coming)
        : (old?.face ?? null),
    card: card(),
  };
}

/** Each result until the watch surely has it. It has those from before `toldUntil`. */
export const resultsFor = (
  file: GlanceSettled | null,
  open: readonly string[],
  toldUntil: string | null,
): ForWatch["settled"] =>
  (file?.settled ?? [])
    .filter(
      ({ id, at }) =>
        toldUntil === null ||
        at > toldUntil ||
        open.some((one) => one.toLowerCase() === id.toLowerCase()),
    )
    .map(({ id, went, canUndo }) => ({ id, went, canUndo }));

type Row = WatchCard["parts"][number]["rows"][number];
const row = (
  text: string,
  details: (string | null | undefined)[],
  severe: string | null = null,
): Row => ({ text, severe, note: inOneLine(details) || null });

/** The words of `CardView`, in the same order. Nothing is shortened. */
export function makeWatchCard(card: EmergencyView): WatchCard {
  const { name, birthDate, bloodType, allergies, medications, conditions, contacts } = card;
  const dates = datesIn(card.country);
  const country = CountryCode.safeParse(card.country).data ?? null;
  const found = emergencyNumber(country, { isTestVersion: isTestVersion() });
  const part = (title: CopyKey, none: CopyKey | null, rows: Row[]) => ({
    title: t("en", title),
    none: none && t("en", none),
    rows,
  });
  return {
    updatedAt: card.updatedAt,
    updatedInWords: dates.moment(card.updatedAt),
    name: name ? shownName(name) : t("en", "emergency.card.noName"),
    bornInWords: birthDate ? dates.date(birthDate) : null,
    emergency:
      found && country
        ? {
            number: found.number,
            countryInWords: countryName(country),
            isReviewed: found.isReviewed,
          }
        : null,
    parts: [
      part(
        "emergency.card.allergies",
        "emergency.card.noAllergies",
        allergies.map((one) => {
          const severity = severityOf(one.severity);
          const stands = isSevere(one.severity);
          const details = [one.reaction, stands ? null : severity, statusOf(one.status)];
          return row(one.name, [...details, originOf(one)], stands ? severity : null);
        }),
      ),
      part(
        "emergency.card.medications",
        "emergency.card.noMedications",
        medications.map((one) =>
          row(one.name, [doseOf(one), one.frequency, statusOf(one.status), originOf(one)]),
        ),
      ),
      ...(conditions.length > 0
        ? [
            part(
              "emergency.card.conditions",
              null,
              conditions.map((one) => row(one.name, [statusOf(one.status), originOf(one)])),
            ),
          ]
        : []),
    ],
    bloodType,
    // The number as they wrote it, to read it aloud, and the one that a phone can call.
    contacts: contacts.map((one) => ({
      name: shownName(one.name),
      note: inOneLine([one.relation, one.phone]) || null,
      phone: toDial(one.phone),
    })),
  };
}
