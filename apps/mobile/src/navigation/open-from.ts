// The three addresses that widgets, the watch and Siri open. Any app on the phone can open one of
// them too. So there are only these, whole and without any values: they open a page, and never save,
// share or change anything.

import { useEffect, useRef } from "react";
import { AppState, Linking } from "react-native";

import { takeAddress } from "../../modules/glance";

/** Which page an address opens. */
const PAGES = new Map([
  ["familia://check-in", "checkIn"],
  ["familia://card", "card"],
  ["familia://doses", "doses"],
] as const);
export type Outside = "checkIn" | "card" | "doses";

/** For how long one waits for someone who has to sign in first. */
const WAITS_MS = 10 * 60 * 1000;

let wanted: { page: Outside; at: number } | null = null;
let hearing: Array<() => void> = [];

/** Without a pattern: anything that is not exactly one of the three opens only the app. */
const pageOf = (url: string | null): Outside | undefined =>
  (PAGES as ReadonlyMap<string | null, Outside>).get(url);

function hear(url: string | null): void {
  const page = pageOf(url);
  if (!page) return;
  wanted = { page, at: Date.now() };
  for (const fn of [...hearing]) fn();
}

/** The one that waits for its page, if it isn't too old. */
function waiting(): typeof wanted {
  if (wanted && Date.now() - wanted.at > WAITS_MS) wanted = null;
  return wanted;
}

let start: Promise<string | null> | null = null;

/**
 * Where nothing gives an address away once, the one that the app was started with is asked for once:
 * the phone gives the same one again when it makes the window anew.
 */
function askOnce(): void {
  if (start) return;
  start = Linking.getInitialURL().catch(() => null);
  void start.then(hear);
}

/**
 * Android gives each press away once, so it is asked whenever there may be one. Only it knows which
 * is new: `getInitialURL` can be the address of an older press, and a press that came before this
 * runs is never told. `told`: what to open if it can't say.
 */
function take(told: string | null): boolean {
  const taking = takeAddress();
  void taking?.then(hear, () => hear(told));
  return taking !== undefined;
}

/** Once, around everything: from here on the app hears of the addresses. */
export function useAddresses(): void {
  useEffect(() => {
    const listeners: Array<{ remove: () => void }> = [
      Linking.addEventListener("url", ({ url }) => {
        if (!take(url)) hear(url);
      }),
    ];
    // Android can't say anything before its window is in front, so it is asked again then.
    if (take(null)) {
      listeners.push(
        AppState.addEventListener("change", (state) => {
          if (state === "active") take(null);
        }),
      );
    } else askOnce();
    return () => listeners.forEach((listener) => listener.remove());
  }, []);
}

/**
 * Gets each page that is wanted, also one from before this was shown. `open` says whether it is
 * done: then it is used up. If not, it waits for whatever is shown next.
 */
export function useOpened(open: (page: Outside, at: number) => boolean): void {
  const now = useRef(open);
  now.current = open;
  useEffect(() => {
    const look = () => {
      const one = waiting();
      // Gone first, or a page that is shown by this would get it once more.
      wanted = null;
      if (one && !now.current(one.page, one.at)) wanted ??= one;
    };
    hearing.push(look);
    look();
    return () => {
      hearing = hearing.filter((fn) => fn !== look);
    };
  }, []);
}
