"use client";

import { useCallback, useRef } from "react";

/**
 * For questions whose answers can overtake each other. Call it when asking. What it gives is
 * called with the answer, and is false if a newer question was answered already.
 */
export function useInOrder(): () => () => boolean {
  const asked = useRef(0);
  const answered = useRef(0);
  return useCallback(() => {
    const mine = ++asked.current;
    return () => {
      if (mine < answered.current) return false;
      answered.current = mine;
      return true;
    };
  }, []);
}
