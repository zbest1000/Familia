"use client";

import { useEffect } from "react";

/** Calls `fn` when someone looks at this tab again. Things may have changed meanwhile. */
export function useOnReturn(fn: () => void): void {
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") fn();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [fn]);
}
