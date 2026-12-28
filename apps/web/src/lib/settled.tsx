"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";

/** Longer than between the taps of a slow double tap. */
const SETTLED_AFTER_MS = 700;

const controlAt = (target: EventTarget | null): Element | null => {
  const found = target instanceof Element ? target.closest("a, button, input, label") : null;
  return found instanceof HTMLLabelElement ? (found.control ?? found) : found;
};

/**
 * Around what must be the person's own choice, such as agreeing. One step replaces another
 * in the same place, so the second tap of a double tap would press what they have not seen.
 * A press in here counts only if it began on the same control, and after everything had been
 * in its place for a moment. That starts again when the page gets longer, because a new text
 * or message moves what is below it, and when the page was hidden.
 *
 * The keyboard and screen readers press without a pointer. For them only the moment counts:
 * the focus moves to a box by itself when something is missing or new.
 *
 * `onlyFirst`: only the first moment counts, for a form that gets longer with its answers.
 * `step`: when it changes, other buttons stand in the same place, and a moment begins again.
 */
export function Settled({
  children,
  className,
  onlyFirst = false,
  step,
}: {
  children: ReactNode;
  className?: string;
  onlyFirst?: boolean;
  step?: string | undefined;
}) {
  const area = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const here = area.current;
    if (!here) return;
    const page = here.closest("main") ?? here;
    let height = 0;
    let since = 0;
    /**
     * What the pointer went down on, and which `since` that was in. Null if nothing has been
     * pressed since the last click.
     */
    let press: { on: Element | null; counts: boolean; since: number } | null = null;
    let forget = 0;
    let settles = 0;

    /** Also before each press, because the observer hears of a change only afterwards. */
    const look = () => {
      const now = page.offsetHeight;
      if (now > height && !(onlyFirst && height > 0)) {
        since = performance.now();
        // For our own browser tests.
        here.dataset.settled = "false";
        window.clearTimeout(settles);
        settles = window.setTimeout(() => (here.dataset.settled = "true"), SETTLED_AFTER_MS);
      }
      height = now;
    };
    // By the time of the event: it may have waited while the page was busy with the step.
    const isSettled = (e: Event) => {
      look();
      return e.timeStamp - since >= SETTLED_AFTER_MS;
    };

    const onDown = (e: PointerEvent) => {
      window.clearTimeout(forget);
      const counts = isSettled(e);
      press = { on: controlAt(e.target), counts, since };
    };
    const onUp = () => {
      // It went down before this was here.
      press ??= { on: null, counts: false, since };
      // The click comes at once, or never.
      forget = window.setTimeout(() => (press = null), 500);
    };
    const onCancel = () => (press = null);
    const onClick = (e: MouseEvent) => {
      const began = press;
      press = null;
      const control = controlAt(e.target);
      if (!control || !here.contains(control)) return;
      look(); // Something may have moved while the finger was down.
      // Without a pointer: a key, a screen reader, or the box after its label.
      const counts = began
        ? began.counts && began.on === control && began.since === since
        : isSettled(e);
      if (counts) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };

    look();
    const observer = new ResizeObserver(look);
    observer.observe(page);
    // On the window and first, so that nothing of the page hears of a press that doesn't count.
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
    window.addEventListener("click", onClick, true);
    return () => {
      observer.disconnect();
      window.clearTimeout(forget);
      window.clearTimeout(settles);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onCancel, true);
      window.removeEventListener("click", onClick, true);
    };
  }, [onlyFirst, step]);

  return (
    <div ref={area} className={className}>
      {children}
    </div>
  );
}
