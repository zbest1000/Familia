import { useMemo, useSyncExternalStore } from "react";

import { healthSource } from "../../lib/health-source";
import { healthSyncOf, type HealthSync, type HealthView } from "../../lib/health-sync";
import { useMe } from "../../lib/signed-in";

const NOTHING: HealthView = {
  ...{ on: null, notAllowed: [], lastAt: null },
  ...{ busy: false, problem: null, leftOut: false },
};
const never = () => () => undefined;

/** For the person who is signed in. `sync` is null where the phone has no health app. */
export function useHealthSync(): { sync: HealthSync | null; view: HealthView } {
  const { id, preferredUnits } = useMe();
  const source = healthSource();
  const weightUnit = preferredUnits === "imperial" ? "lb" : "kg";
  const sync = useMemo(
    () => source && healthSyncOf(source, { userId: id, weightUnit }),
    [source, id, weightUnit],
  );
  const view = useSyncExternalStore(sync?.subscribe ?? never, sync?.current ?? (() => NOTHING));
  return { sync, view };
}
