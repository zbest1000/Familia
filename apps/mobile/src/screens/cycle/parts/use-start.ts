import { useState } from "react";

/**
 * What a form begins with: what was `loaded`, or what they took in place of it, until something is
 * loaded again. So they get what they were shown, also without a connection.
 */
export function useStart<T>(loaded: object, start: T): [T, (taken: T) => void] {
  const [taken, setTaken] = useState<{ over: object; start: T } | null>(null);
  return [
    taken?.over === loaded ? taken.start : start,
    (next) => setTaken({ over: loaded, start: next }),
  ];
}
