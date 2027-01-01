import { useEffect } from "react";
import { AppState } from "react-native";

import { canKeep, on } from "../../../modules/glance";
import { onSaved } from "../api";

import {
  forget,
  forgetOld,
  heardOfFailedCard,
  heardOfOtherWatch,
  heardOfWatch,
  refresh,
  rest,
} from "./keep";

/**
 * Brings widgets up to date when the app opens or comes back to the front, after each change that is
 * saved, and when the phone is in another time zone. It shows nothing.
 */
export function KeepGlance() {
  useEffect(() => {
    const now = () => void refresh();
    now();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") now();
    });
    const stopSaved = onSaved(() => void refresh({ afterSave: true }));
    const stopZone = on("zoneChanged", now);
    const stopWatch = on("watchChanged", now);
    return () => {
      front.remove();
      stopSaved();
      stopZone();
      stopWatch();
    };
  }, []);
  return null;
}

/**
 * What the watch says counts also while nobody is signed in: then it can tell that it is empty. And
 * another watch that they begin to use has to hear that it must be.
 */
export function useWatchSays(): void {
  useEffect(() => {
    const stopSays = on("fromWatch", (json) => void heardOfWatch(json));
    const stopFailed = on("cardFailed", () => void heardOfFailedCard());
    const stopOther = on("watchChanged", () => void heardOfOtherWatch());
    return () => {
      stopSays();
      stopFailed();
      stopOther();
    };
  }, []);
}

/**
 * While their account can't be used, nothing of it is outside the app. What can't be removed is
 * tried again when the app comes to the front, and what is too old by then goes: the app can stay
 * open for days.
 */
export function useRestGlance(cantBeUsed: boolean): void {
  useEffect(() => {
    if (!cantBeUsed) return undefined;
    let isLeft = false;
    const tryIt = async () => {
      isLeft = await rest().then(
        () => false,
        () => true,
      );
    };
    void tryIt();
    const front = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void (isLeft ? tryIt() : forgetOld().catch(() => undefined));
    });
    return () => front.remove();
  }, [cantBeUsed]);
}

/**
 * While nobody knows if their account can be used, for example without a connection, nothing is sent.
 * But what waits is not kept for longer because of that.
 */
export function useForgetOld(isUnknown: boolean): void {
  useEffect(() => {
    if (!isUnknown || !canKeep) return undefined;
    const now = () => void forgetOld().catch(() => undefined);
    now();
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") now();
    });
    return () => front.remove();
  }, [isUnknown]);
}

/**
 * At a start without anyone, also if nobody could tell before who it was. The app can stay open for
 * days after that, so it looks for what is too old again when it comes to the front.
 */
export function useForgetGlance(nobody: boolean): void {
  useEffect(() => {
    if (!nobody) return undefined;
    void forget("ended").catch(() => undefined);
    // Without the module nothing waits here.
    if (!canKeep) return undefined;
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") void forgetOld().catch(() => undefined);
    });
    return () => front.remove();
  }, [nobody]);
}
