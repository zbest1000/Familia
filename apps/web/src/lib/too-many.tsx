"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { useState } from "react";

import { secondsToWait } from "@/lib/api";

/** Where something couldn't be loaded: when to try again, if there were too many requests. */
export function TooMany() {
  // As it was when it failed. A number that counts down would be read out again and again.
  const [seconds] = useState(secondsToWait);
  if (seconds === 0) return null;
  return (
    <Text emphasis="secondary" className="mt-2">
      {t("en", "wait.seconds", { seconds })}
    </Text>
  );
}
