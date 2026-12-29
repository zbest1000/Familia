// What the person has turned on outside the app. All of it is off at first. It is kept on this phone
// only, belongs to one sign-in, and goes with it. So everything is off again for whoever is next.

import * as SecureStore from "expo-secure-store";

import { onlyHere } from "../in-parts";

/** The first three have the names of their parts in the glance. */
export const WIDGETS = ["nextDose", "checkIn", "allergies"] as const;
export type WidgetSwitch = (typeof WIDGETS)[number];
export const SWITCHES = [...WIDGETS, "siri"] as const;
export type SwitchName = (typeof SWITCHES)[number];

const KEY = "familia.glance.switches";

function madeOut(text: string | null): { turn?: unknown; on?: unknown } | null {
  try {
    return JSON.parse(text ?? "null") as { turn?: unknown; on?: unknown } | null;
  } catch {
    return null;
  }
}

/** Nothing is on if it was for another turn, or can't be made out. Fails if the phone can't read. */
export async function readSwitches(turn: string): Promise<Set<SwitchName>> {
  const text = await SecureStore.getItemAsync(KEY);
  const kept = madeOut(text);
  const on: unknown[] = kept?.turn === turn && Array.isArray(kept.on) ? kept.on : [];
  return new Set(SWITCHES.filter((name) => on.includes(name)));
}

export const writeSwitches = (turn: string, on: ReadonlySet<SwitchName>): Promise<void> =>
  SecureStore.setItemAsync(KEY, JSON.stringify({ turn, on: [...on] }), onlyHere());

export const removeSwitches = (): Promise<void> => SecureStore.deleteItemAsync(KEY);
