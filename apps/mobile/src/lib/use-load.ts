import { t } from "@familia/copy";
import { mayHaveWorked, waitAfter } from "@familia/sdk";
import { useNavigation } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { whyFailed } from "./why-failed";

export type Loaded<T> = {
  /**
   * Null until there is an answer. After that the last one stays until there is a newer one, or
   * until the API refuses to give it.
   */
  data: T | null;
  /** What to say if there is none. Never show an empty list then. */
  failed: string | null;
  /** Asks again. What was wrong goes away meanwhile, but not what is there. */
  reload: () => Promise<void>;
};

/** The API said no. Without an answer, with a broken server or too many requests, nobody knows. */
const isRefused = (err: unknown) => !mayHaveWorked(err) && waitAfter(err) === null;

/**
 * Loads something when the screen opens, and again when the person comes back to it: from
 * another screen, where they may have added something, or from the website or another app. If
 * nobody knows the answer then, such as without a connection, what is shown stays. If the API
 * refuses, it goes: the record may be deleted, or someone may have stopped sharing it.
 *
 * `load` may be a new function each time. For another record, use another screen, or a `key`.
 */
export function useLoad<T>(
  load: () => Promise<T>,
  otherwise: string = t("en", "phone.loadFailed"),
): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const navigation = useNavigation();

  const now = useRef({ load, otherwise });
  now.current = { load, otherwise };
  // The questions, by number. Answers can overtake each other, and only the last one counts.
  const asked = useRef(0);
  const hasData = useRef(false);

  const ask = useCallback(async (quietly: boolean) => {
    const mine = ++asked.current;
    if (!quietly) setFailed(null);
    try {
      const answer = await now.current.load();
      if (mine !== asked.current) return;
      hasData.current = true;
      setData(answer);
      setFailed(null);
    } catch (err) {
      if (mine !== asked.current) return;
      if (isRefused(err)) {
        hasData.current = false;
        setData(null);
      } else if (quietly && hasData.current) return;
      setFailed(whyFailed(err, now.current.otherwise));
    }
  }, []);

  useEffect(() => {
    void ask(false);
    // One that is under another screen waits until they come back to it.
    let isOld = false;
    const again = () => {
      isOld = false;
      void ask(true);
    };
    const front = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      if (navigation.isFocused()) again();
      else isOld = true;
    });
    const stopBlur = navigation.addListener("blur", () => {
      isOld = true;
    });
    const stopFocus = navigation.addListener("focus", () => {
      if (isOld) again();
    });
    return () => {
      front.remove();
      stopBlur();
      stopFocus();
      asked.current++;
    };
  }, [ask, navigation]);

  const reload = useCallback(() => ask(false), [ask]);
  return { data, failed, reload };
}
