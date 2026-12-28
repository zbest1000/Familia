"use client";

import { isNotFound } from "@familia/sdk";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";

import type { InsurancePlan } from "@familia/domain";

export type LoadedPlan =
  | { is: "loading" | "failed" | "gone" }
  | { is: "here"; plan: InsurancePlan };

/** One plan with its member ID, for its card and for the form that changes it. */
export function usePlan(id: string) {
  const [loaded, setLoaded] = useState<LoadedPlan>({ is: "loading" });
  const load = useCallback(async () => {
    try {
      setLoaded({ is: "here", plan: await api.getInsurancePlan(id) });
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
