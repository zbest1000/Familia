import { useEffect, useState } from "react";

import type { Form } from "../use-form";

/** What someone changed in a form, compared to what was in it. */
export function changedIn<V extends object>(values: V, before: V): Partial<V> {
  const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  return Object.fromEntries(
    Object.entries(values).filter(([name, value]) => !isSame(value, Reflect.get(before, name))),
  ) as Partial<V>;
}

/**
 * The saved record that a form changes. If it turns out that it was changed somewhere else,
 * `onNewer` puts the newer one in its place, and what the person changed is carried over into a
 * new form: give the form `version` as its `key` and in its name, so that an old draft is never
 * saved over something newer.
 */
export function useVersions<R extends { updatedAt: string }, V extends object>(
  loaded: R | null,
  valuesOf: (record: R | null) => V,
) {
  const [{ saved, carried }, setNow] = useState<{ saved: R | null; carried: Partial<V> | null }>({
    saved: loaded,
    carried: null,
  });
  return {
    saved,
    carried,
    version: saved?.updatedAt ?? "new",
    onNewer: (newer: R, values: V) =>
      setNow({ saved: newer, carried: changedIn(values, valuesOf(saved)) }),
  };
}

/** Puts what was carried over into the new form, once. */
export function useCarried<V extends object>(form: Form<V>, carried: Partial<V> | null) {
  useEffect(() => {
    if (carried) form.set(carried);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for each new form
  }, []);
}
