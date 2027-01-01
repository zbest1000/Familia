// What a PIN is, and which ones are too easy to guess. It compares digits and uses no pattern.

export const PIN_LENGTH = 6;

export const DIGITS = "0123456789";

export const isPin = (digits: string): boolean =>
  digits.length === PIN_LENGTH && [...digits].every((digit) => DIGITS.includes(digit));

/** "same": 000000. "run": 123456. "repeat": 121212 or 123123. "common": many people take it. */
export type Weak = "same" | "run" | "repeat" | "common";

const COMMON = ["112233", "332211", "123321", "159753", "147258", "111222", "222111"];

/** Whether each digit is `step` after the one before. After 9 comes 0. */
const goesBy = (pin: string, step: number): boolean =>
  [...pin].every((digit, at) => at === 0 || (Number(pin[at - 1]) + step) % 10 === Number(digit));

const repeats = (pin: string, length: number): boolean =>
  pin === pin.slice(0, length).repeat(PIN_LENGTH / length);

/** Null if it is good enough. A birthday is not found: the page asks them not to take it. */
export function whyWeak(pin: string): Weak | null {
  if (goesBy(pin, 0)) return "same";
  // One back is nine on.
  if (goesBy(pin, 1) || goesBy(pin, 9)) return "run";
  if (repeats(pin, 2) || repeats(pin, 3)) return "repeat";
  return COMMON.includes(pin) ? "common" : null;
}
