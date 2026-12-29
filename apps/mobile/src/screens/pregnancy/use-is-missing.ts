import { useState } from "react";

import type { Loaded } from "../../lib/use-load";

/**
 * Whether it could not be loaded and is still not there, also while it tries again: `failed` is
 * null then, and with a bad connection that takes long. For what a page must say without it too.
 */
export function useIsMissing({ data, failed }: Pick<Loaded<unknown>, "data" | "failed">): boolean {
  const [hasFailed, setHasFailed] = useState(false);
  if (failed !== null && !hasFailed) setHasFailed(true);
  return hasFailed && data === null;
}
