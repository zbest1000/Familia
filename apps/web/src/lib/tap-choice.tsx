import type { ReactNode } from "react";

/** How a button looks that is chosen by a tap, and how it looks once it is. */
export const tapLook = (isChosen: boolean) =>
  `inline-flex min-h-11 min-w-11 max-w-full items-center justify-center rounded-3xl border px-3 py-2 text-base ${
    isChosen
      ? "border-ink-900 bg-ink-900 text-white forced-colors:border-4"
      : "border-ink-400 bg-white text-ink-900"
  }`;

/**
 * One of several answers of which one counts, as a button. It is a real radio button, so the
 * arrow keys and screen readers work as people know them. Put them in a `radiogroup`.
 */
export function TapChoice({
  name,
  isChosen,
  onChoose,
  children,
}: {
  /** The same for all of one question. */
  name: string;
  isChosen: boolean;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <label className="relative inline-flex max-w-full">
      <input
        type="radio"
        name={name}
        checked={isChosen}
        onChange={onChoose}
        className="peer absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none opacity-0"
      />
      <span
        className={`${tapLook(isChosen)} peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink-900 ${
          isChosen ? "" : "peer-enabled:peer-hover:bg-ink-50"
        }`}
      >
        {children}
      </span>
    </label>
  );
}
