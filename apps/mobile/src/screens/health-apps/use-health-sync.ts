import { usualUnits } from "@familia/domain";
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
  const { id, country } = useMe();
  const source = healthSource();
  const sync = useMemo(() => {
    const isImperial = country !== null && usualUnits(country) === "imperial";
    return source && healthSyncOf(source, { userId: id, weightUnit: isImperial ? "lb" : "kg" });
  }, [source, id, country]);
  const view = useSyncExternalStore(sync?.subscribe ?? never, sync?.current ?? (() => NOTHING));
  return { sync, view };
}
