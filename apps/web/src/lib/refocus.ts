"use client";

import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

/**
 * Keeps the keyboard's place. A browser drops the focus when the control that has
 * it is disabled, as our buttons are while they work, or goes away. Someone who
 * uses a keyboard or a screen reader is then back at the top of the page.
 *
 * Call `refocus` when a step is over. It moves the focus to `opener`, if that is
 * still on the page, or else to the first thing in `area` with `data-focus`: the
 * new heading, message or field.
 */
export function useRefocus<T extends HTMLElement>(): {
  area: RefObject<T | null>;
  refocus: (opener?: Element | null) => void;
} {
  const area = useRef<T>(null);
  const back = useRef<Element | null>(null);
  const [turn, setTurn] = useState(0);

  // After rendering, when the control works again or the new one is there.
  useEffect(() => {
    if (turn === 0) return;
    const opener = back.current;
    const target =
      opener instanceof HTMLElement && opener !== document.body && opener.isConnected
        ? opener
        : area.current?.querySelector<HTMLElement>("[data-focus]");
    target?.focus();
  }, [turn]);

  const refocus = useCallback((opener: Element | null = null) => {
    back.current = opener;
    setTurn((n) => n + 1);
  }, []);

  return { area, refocus };
}
