import { t, type CopyKey } from "@familia/copy";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { onNotReady, whoIsSignedIn } from "./api";
import { whyNoAnswer } from "./why-failed";

import type { Me } from "@familia/sdk";

export type AccountState = Me["accountState"];

export type AccountView =
  | { is: "loading" }
  /** We couldn't ask, and don't know the state. `why` is for the person. */
  | { is: "failed"; why: string }
  | { is: "known"; me: Me };

/** What to say when they check again, and nothing has changed. */
const STILL = {
  needs_details: "phone.acct.still.setup",
  needs_consent: "phone.acct.still.setup",
  needs_guardian: "phone.acct.still.guardian",
  consent_withdrawn: "phone.acct.still.withdrawn",
  restricted: "phone.acct.still.restricted",
} as const satisfies Record<Exclude<AccountState, "ready">, CopyKey>;

/** After how long it asks again by itself while nobody knows, in milliseconds. The last one repeats. */
const AGAIN = [5_000, 15_000, 30_000];

let checkNow: (() => Promise<string | null>) | null = null;

/** Asks again who is signed in, after they changed something about their account here. */
export const askAgain = (): Promise<string | null> => checkNow?.() ?? Promise.resolve(null);

let startAnew: (() => void) | null = null;

/**
 * Something here ended what the account can be used for. Nothing is known until the API has said
 * it, so every page of it closes at once, also if there is no connection then.
 */
export const askAnew = (): void => startAnew?.();

/**
 * Whether the account of the person who is signed in can be used. It asks at the start,
 * when the app comes back to the front, and when `check` is called. The answer that was
 * there stays until there is a new one.
 *
 * When the API refuses a request because the account is not ready any more, nothing is
 * known until it has been asked again. Whoever shows health data only for a state that is
 * known to be ready then shows none.
 *
 * `check` says why the account can't be used yet, or null if it can.
 */
export function useAccount(): { view: AccountView; check: () => Promise<string | null> } {
  const [view, setView] = useState<AccountView>({ is: "loading" });

  // The questions, by number. Answers can overtake each other: one that is older than what
  // is known already changes nothing.
  const asked = useRef(0);
  const known = useRef(0);

  const ask = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const me = await whoIsSignedIn();
      // Without anyone, the sign-in screen is there by now.
      if (!me || mine <= known.current) return null;
      known.current = mine;
      setView({ is: "known", me });
      return me.accountState === "ready" ? null : t("en", STILL[me.accountState]);
    } catch (err) {
      // A newer question may tell yet.
      if (mine !== asked.current || mine <= known.current) return null;
      const why = whyNoAnswer(err, {
        failed: t("en", "phone.checkFailed"),
        offline: t("en", "phone.checkNoAnswer"),
      });
      setView((before) =>
        before.is === "known" || (before.is === "failed" && before.why === why)
          ? before
          : { is: "failed", why },
      );
      return why;
    }
  }, []);

  /** The newest question that has no answer yet. */
  const running = useRef<Promise<string | null> | null>(null);
  const check = useCallback(() => {
    const mine = ask().finally(() => {
      if (running.current === mine) running.current = null;
    });
    running.current = mine;
    return mine;
  }, [ask]);

  useEffect(() => {
    const forgetQuestions = () => {
      known.current = asked.current;
    };
    const anew = () => {
      forgetQuestions();
      setView({ is: "loading" });
      void check();
    };
    const stopNotReady = onNotReady(anew);
    const front = AppState.addEventListener("change", (state) => {
      // They may finish on the website now, so a question from before is too old then.
      if (state === "background") running.current = null;
      if (state === "active" && !running.current) void check();
    });
    void check();
    checkNow = check;
    startAnew = anew;
    return () => {
      checkNow = startAnew = null;
      stopNotReady();
      front.remove();
      forgetQuestions();
    };
  }, [check]);

  // The connection often comes back by itself. So it asks again without being told to, less and less
  // often, and only while they look at it.
  const isFailed = view.is === "failed";
  useEffect(() => {
    if (!isFailed) return undefined;
    let wait: ReturnType<typeof setTimeout> | undefined;
    let isInFront = true;
    let times = 0;
    const next = () => {
      wait = setTimeout(
        () => {
          times++;
          if (isInFront && !running.current) void check();
          next();
        },
        AGAIN[Math.min(times, AGAIN.length - 1)],
      );
    };
    next();
    const front = AppState.addEventListener("change", (state) => {
      isInFront = state === "active";
    });
    return () => {
      clearTimeout(wait);
      front.remove();
    };
  }, [isFailed, check]);

  return { view, check };
}
