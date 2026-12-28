import { Text } from "@familia/ui-web";
import { useId } from "react";

/** A button that is on or off. */
export const CHIP = "min-h-11 min-w-11 max-w-full rounded-full px-4 py-1 text-sm";
export const chipLook = (on: boolean) =>
  on ? "border border-ink-900 bg-ink-900 text-white" : "border border-ink-400 bg-white";

/** A question that is answered with a tap. A second tap takes the answer back. */
export function Chips<T extends string | number>({
  label,
  hint,
  options,
  isOn,
  onTap,
}: {
  label: string;
  hint?: string;
  options: { value: T; name: string }[];
  isOn: (value: T) => boolean;
  onTap: (value: T) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} aria-describedby={hint ? `${id}-hint` : undefined}>
      <Text id={id} className="font-medium">
        {label}
      </Text>
      {hint ? (
        <Text id={`${id}-hint`} emphasis="secondary" className="text-sm">
          {hint}
        </Text>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map(({ value, name }) => (
          <button
            key={value}
            type="button"
            aria-pressed={isOn(value)}
            onClick={() => onTap(value)}
            className={`${CHIP} ${chipLook(isOn(value))}`}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
