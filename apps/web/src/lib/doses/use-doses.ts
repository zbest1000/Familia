"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { zoneHere } from "@/lib/doses/words";
import { useOnReturn } from "@/lib/on-return";

/** `failed`: it couldn't be loaded, or not again. What was there before may be out of date. */
function useLoaded<T>(get: () => Promise<T>) {
  const [loaded, setLoaded] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setLoaded(await get());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [get]);
  useEffect(() => void load(), [load]);
  // The day may have changed since, or something was marked on another device.
  useOnReturn(useCallback(() => void load(), [load]));
  return { loaded, failed, load };
}

const getToday = () => api.getMedicationDay(zoneHere());
export const useToday = () => useLoaded(getToday);

/** `until`: the last day to show, or undefined for today. */
export const usePastDoses = (until: string | undefined) =>
  useLoaded(useCallback(() => api.getDoseHistory(zoneHere(), until), [until]));
