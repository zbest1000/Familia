import { t } from "@familia/copy";
import { useEffect } from "react";
import { AppState } from "react-native";

import { api, getUserId } from "../api";
import { heardOfCard } from "../glance/keep";
import { notice } from "../notice";
import { useMe } from "../signed-in";

import { readCardCopy, removeCardCopy, replaceCardCopy, type CardCopy } from "./card-copy";

import type { EmergencyView } from "@familia/domain";

/** The copy on this phone, if it is theirs. */
export async function copyOf(owner: string): Promise<CardCopy | null> {
  const copy = await readCardCopy();
  return copy?.owner === owner ? copy : null;
}

let turns = 0;
let newest = 0;
/** Take one before you ask for the card: answers can overtake each other. */
export const takeTurn = (): number => ++turns;

/**
 * Puts the newest card in place of the copy, if there is one, and gives the copy that is there
 * after that. If it can't be kept, the old one is gone too, and this tells the person: they
 * would rely on it. It never fails.
 */
export async function followCard(
  owner: string,
  card: EmergencyView | null,
  turn: number = takeTurn(),
): Promise<CardCopy | null> {
  if (turn < newest) return copyOf(owner);
  newest = turn;
  heardOfCard(card?.updatedAt ?? null);
  const isTheirs = () => getUserId() === owner;
  const before = await copyOf(owner);
  try {
    return await replaceCardCopy(owner, card, isTheirs);
  } catch {
    const left = await copyOf(owner);
    if (before && card && !left && isTheirs()) {
      notice.show(t("en", "phone.card.lost"), t("en", "phone.card.lostWhy"));
    }
    return left;
  }
}

/**
 * While the person uses the app, brings the copy up to date: at the start, and when the app
 * comes back to the front. As KeepsEmergencyCopy on the website. A copy of someone else goes at
 * once. Without a copy it asks for nothing.
 */
export function KeepsCardCopy() {
  const { id } = useMe();
  useEffect(() => {
    async function follow() {
      const copy = await readCardCopy();
      if (!copy) return;
      if (copy.owner !== id) return removeCardCopy();
      const turn = takeTurn();
      const { card } = await api.shownEmergencyCard();
      await followCard(id, card, turn);
    }
    // The one from before stays if nobody knows the answer, and says that it may be old.
    const run = () => void follow().catch(() => undefined);
    run();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") run();
    });
    return () => front.remove();
  }, [id]);
  return null;
}
