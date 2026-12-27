import { useMemo } from "react";
import { encode } from "uqr";

/** Drawn here in the page: the text goes to no other service. */
export function QrCode({
  text,
  label,
  className = "h-56 w-56",
}: {
  text: string;
  label: string;
  /** Its size. */
  className?: string;
}) {
  const { size, path } = useMemo(() => {
    // The empty border is part of the standard. Without it, some apps can't scan.
    const { size, data } = encode(text, { ecc: "M", border: 4 });
    const squares = data.flatMap((row, y) =>
      row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])),
    );
    return { size, path: squares.join("") };
  }, [text]);
  return (
    // Always black on white: many apps can't read it the other way round.
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={`max-w-full rounded-md border border-zinc-200 bg-white ${className}`}
    >
      <path d={path} fill="black" />
    </svg>
  );
}
