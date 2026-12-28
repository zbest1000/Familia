"use client";

import { isNotFound } from "@familia/sdk";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";

import type { CheckIn } from "@familia/domain";

export type Loaded = { is: "loading" | "failed" | "gone" } | { is: "here"; saved: CheckIn };

/** One saved check-in, for its page and for the form that corrects it. */
export function useCheckIn(id: string) {
  const [loaded, setLoaded] = useState<Loaded>({ is: "loading" });
  const load = useCallback(async () => {
    try {
      setLoaded({ is: "here", saved: await api.getCheckIn(id) });
    } catch (err) {
      setLoaded({ is: isNotFound(err) ? "gone" : "failed" });
    }
  }, [id]);
  const retry = useCallback(() => {
    setLoaded({ is: "loading" });
    void load();
  }, [load]);
  useEffect(() => void load(), [load]);
  return { loaded, retry };
}
