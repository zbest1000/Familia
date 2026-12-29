"use client";

import { Heading, Text } from "@familia/ui-web";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useRefocus } from "@/lib/refocus";
import { Settled } from "@/lib/settled";
import { whyNotSaved } from "@/lib/why-failed";

const DOUBLE_TAP_MS = 500;

/**
 * A button for something that can't be undone, or that others notice. It first says what
 * happens, and the way out comes first. The second tap of a double tap does nothing.
 */
export function AskFirst({
  open,
  label,
  title,
  children,
  more,
  yes,
  no,
  failed,
  disabled = false,
  onYes,
}: {
  open: string;
  /** What a screen reader says for the button, if there are several alike. */
  label?: string;
  title: string;
  /** What happens. */
  children: ReactNode;
  /** What is not needed to decide. It comes last, so it never moves the buttons away. */
  more?: ReactNode;
  yes: string;
  no: string;
  /** What to say if `onYes` fails, unless it gives a reason itself. */
  failed: string;
  /** While the page does something else that this would get in the way of. */
  disabled?: boolean;
  /** What went wrong, if it knows, or else nothing. */
  onYes: () => Promise<string | null | void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const askedAt = useRef(0);
  const confirm = useRef<HTMLButtonElement>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  // The focus only brings the title into view. On a low screen, the buttons would be below.
  useEffect(() => {
    if (asking) area.current?.scrollIntoView({ block: "nearest" });
  }, [asking, area]);

  function ask(now: boolean) {
    askedAt.current = performance.now();
    setAsking(now);
    setError(null);
    refocus();
  }

  async function onConfirm() {
    setBusy(true);
    setError(null);
    try {
      const problem = await onYes();
      if (problem) {
        setError(problem);
        refocus(confirm.current);
      } else setAsking(false);
    } catch (err) {
      setError(whyNotSaved(err, failed));
      refocus(confirm.current);
    }
    setBusy(false);
  }

  if (!asking) {
    return (
      <Settled key="ask">
        <div ref={area}>
          <button
            type="button"
            data-focus
            aria-label={label}
            disabled={disabled}
            onClick={() => ask(true)}
            className={SECOND_BUTTON}
          >
            {open}
          </button>
        </div>
      </Settled>
    );
  }
  // Another one than before, because a press counts only once its step has settled.
  return (
    <Settled key="asking" className="w-full">
      <div
        ref={area}
        // If the page has scrolled, the second tap of a double tap can land beside it all.
        onBlur={({ relatedTarget }) => {
          if (!relatedTarget && performance.now() - askedAt.current < DOUBLE_TAP_MS) refocus();
        }}
        className="flex w-full flex-col items-start gap-3 [&>*]:max-w-full"
      >
        <Heading level={3} data-focus tabIndex={-1} className="!text-base outline-none">
          {title}
        </Heading>
        {children}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => ask(false)}
            className={SECOND_BUTTON}
          >
            {no}
          </button>
          <button
            type="button"
            ref={confirm}
            disabled={busy || disabled}
            onClick={() => void onConfirm()}
            className={SECOND_BUTTON}
          >
            {yes}
          </button>
        </div>
        {error ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {error}
          </Text>
        ) : null}
        {more}
      </div>
    </Settled>
  );
}
