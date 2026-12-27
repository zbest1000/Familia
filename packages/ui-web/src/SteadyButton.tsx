"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type Ref } from "react";

/** Longer than between the two taps of a double tap. */
const SETTLED_AFTER_MS = 600;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };

/**
 * A button that comes up where another one was, or that can't be undone. Some people tap
 * everything twice, and the second tap would press whatever is under the finger by then. So
 * a press counts only if it began on this button, and not right after the button came up.
 *
 * Give it a `key` if it stays while the step around it changes.
 */
export function SteadyButton({ onPointerDown, onClick, ...rest }: Props) {
  const cameUp = useRef(Infinity);
  const began = useRef(false);
  useEffect(() => {
    cameUp.current = performance.now();
  }, []);
  const isSettled = () => performance.now() - cameUp.current >= SETTLED_AFTER_MS;

  return (
    <button
      type="button"
      {...rest}
      onPointerDown={(e) => {
        began.current = isSettled();
        onPointerDown?.(e);
      }}
      onClick={(e) => {
        // `detail` is 0 for the keyboard and for a screen reader, which have no pointer.
        const counts = e.detail === 0 ? isSettled() : began.current;
        began.current = false;
        if (counts) onClick?.(e);
        else e.preventDefault();
      }}
    />
  );
}
