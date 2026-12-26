"use client";

import { t } from "@familia/copy";
import { Card, Text } from "@familia/ui-web";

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
  return (
    <Card role="alert" className={className}>
      <Text emphasis="secondary">{message}</Text>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 rounded-md border border-zinc-300 px-3 py-1.5 text-sm"
      >
        {t("en", "page.tryAgain")}
      </button>
    </Card>
  );
}
