import { useEffect, useState } from "react";

/** Longer than between the taps of a slow double tap, in milliseconds. */
export const SETTLED_AFTER = 700;

/**
 * For buttons that must be the person's own choice, and that stand where others stood before: the second
 * tap of a double tap would press what nobody has read yet. False for the first moment, and again each
 * time that `step` changes. As `Settled` of the website.
 */
export function useSettled(step: string): boolean {
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    const wait = setTimeout(() => setSettled(step), SETTLED_AFTER);
    return () => clearTimeout(wait);
  }, [step]);
  return settled === step;
}
