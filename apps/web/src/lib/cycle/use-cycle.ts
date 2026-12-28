"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";

import type { CycleCalendar, CycleDay } from "@familia/domain";

/** The person's calendar, and what changes it here after the API has saved the same. */
export function useCycle() {
  const [calendar, setCalendar] = useState<CycleCalendar | null>(null);
  const [failed, setFailed] = useState(false);

  /** Gives what it got, or null if that failed. */
  const load = useCallback(async () => {
    setFailed(false);
    try {
      const got = await api.getCycle();
      setCalendar(got);
      return got;
    } catch {
      setFailed(true);
      return null;
    }
  }, []);
  useEffect(() => void load(), [load]);

  /** What there is for a date now, or nothing. */
  const putDay = useCallback((date: string, day: CycleDay | null) => {
    setCalendar((before) => {
      if (!before) return before;
      const others = before.days.filter((one) => one.date !== date);
      const days = day ? [...others, day] : others;
      return { ...before, days, hasDays: days.length > 0 };
    });
  }, []);

  return { calendar, failed, load, putDay };
}
