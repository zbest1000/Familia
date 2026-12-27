"use client";

import { t } from "@familia/copy";
import { Card, Text } from "@familia/ui-web";
import { useEffect, useRef } from "react";

import { TooMany } from "@/lib/too-many";

/** The button went away with the focus while it tried. It gets it back if it is needed again. */
let tried = false;

/**
 * In place of something that couldn't be loaded, so that it can't look as if there
 * is nothing.
 */
export function LoadFailed({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry: () => void;
  className?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (tried) button.current?.focus();
    tried = false;
  }, []);

  function onClick() {
    tried = true;
    onRetry();
  }

  return (
    <Card role="alert" className={className}>
      <Text emphasis="secondary">{message}</Text>
      <TooMany />
      <button
        type="button"
        ref={button}
        onClick={onClick}
        className="mt-3 min-h-11 rounded-md border border-zinc-300 px-3 py-1.5 text-sm"
      >
        {t("en", "page.tryAgain")}
      </button>
    </Card>
  );
}
