"use client";

import { Heading } from "@familia/ui-web";
import { useEffect, useRef } from "react";

/** A screen reader and the keyboard start here, because one step follows another without a new page. */
export function FocusedTitle({ children }: { children: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <Heading level={1} ref={heading} tabIndex={-1} className="outline-none">
      {children}
    </Heading>
  );
}
