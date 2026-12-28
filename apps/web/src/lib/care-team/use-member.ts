"use client";

import { isNotFound } from "@familia/sdk";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";

import type { CareTeamMember } from "@familia/domain";

export type Loaded = { is: "loading" | "failed" | "gone" } | { is: "here"; member: CareTeamMember };

/** One of the care team, for the page and for the form that changes it. */
export function useMember(id: string) {
  const [loaded, setLoaded] = useState<Loaded>({ is: "loading" });
  const load = useCallback(async () => {
    setLoaded({ is: "loading" });
    try {
      setLoaded({ is: "here", member: await api.getCareTeamMember(id) });
    } catch (err) {
      setLoaded({ is: isNotFound(err) ? "gone" : "failed" });
    }
  }, [id]);
  useEffect(() => void load(), [load]);
  return { loaded, retry: () => void load() };
}
