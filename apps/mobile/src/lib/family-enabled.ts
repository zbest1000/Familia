import { useCallback, useState } from "react";

import { api } from "./api";

/**
 * Whether to show the Family tab. Family features are on unless the server turns them
 * off, so the tab is there too if we couldn't ask. `ask` does so, until there is an answer.
 */
export function useFamilyEnabled(): { shown: boolean; ask: () => Promise<void> } {
  const [answer, setAnswer] = useState<boolean | "asking" | "failed">("asking");
  const ask = useCallback(async () => {
    if (typeof answer === "boolean") return;
    try {
      setAnswer((await api.me()).familyEnabled);
    } catch {
      // The home screen says so when the server can't be reached.
      setAnswer("failed");
    }
  }, [answer]);
  return { shown: answer === true || answer === "failed", ask };
}
