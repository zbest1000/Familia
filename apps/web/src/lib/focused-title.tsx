"use client";

import { Heading } from "@familia/ui-web";
import { useEffect, useRef } from "react";

/** A screen reader and the keyboard start here, because one step follows another without a new page. */
export function FocusedTitle({ children, level = 1 }: { children: string; level?: 1 | 2 }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <Heading
      level={level}
      ref={heading}
      tabIndex={-1}
      className={`outline-none ${level === 2 ? "!text-xl" : ""}`}
    >
      {children}
    </Heading>
  );
}
