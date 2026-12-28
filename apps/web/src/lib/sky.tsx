import type { ReactNode } from "react";

type Time = "morning" | "day" | "evening" | "night";

/** What the sky looks like at an hour of the clock. */
export function timeAt(hour: number): Time {
  if (hour < 5 || hour >= 21) return "night";
  if (hour < 10) return "morning";
  return hour < 17 ? "day" : "evening";
}

/** A quiet view that follows the day, with something to read below it. */
export function Sky({
  time,
  className = "",
  children,
}: {
  time: Time;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`sky sky-${time} overflow-hidden ${className}`}>
      <div aria-hidden="true" className="sky-scene">
        <div className="sky-sun" />
        <svg viewBox="0 0 400 120" preserveAspectRatio="none">
          <path className="sky-far" d="M0 58C60 18 110 22 170 48S300 74 400 20V121H0z" />
          <path className="sky-middle" d="M0 88C70 92 120 50 200 58S330 96 400 66V121H0z" />
          <path className="sky-near" d="M0 96C90 74 170 116 260 108S360 92 400 100V121H0z" />
        </svg>
      </div>
      {children}
    </div>
  );
}
