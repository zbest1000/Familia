/** Two things on one line. The dot stays with the words before it, so no line begins with one. */
const DOT = "\u00a0· ";

/** Several things on one line, without those that are not there. Some have a dot inside already. */
export const inOneLine = (parts: readonly (string | null | undefined | false)[]): string =>
  parts
    .filter((part): part is string => Boolean(part))
    .map((part) => part.replaceAll(" · ", DOT))
    .join(DOT);

/** The same for a screen reader, which would name each dot. */
export const withoutDots = (line: string): string => line.replaceAll(DOT, ", ");

const isDigit = (sign: string) => sign >= "0" && sign <= "9";
/** What may stand between the digits of a phone number. */
const BETWEEN_DIGITS = new Set([" ", "(", ")", "-", "."]);
/** Shorter ones, such as a year or a dose, are no phone number. */
const LEAST_DIGITS = 7;

/**
 * Keeps a phone number in one line, wherever it stands in the words. `isWhole` is false where not all
 * of it has room in one line, as with very large text: then only its last two groups stay together. It
 * is read sign by sign: no pattern runs over what a person wrote.
 */
export function keepNumber(words: string, isWhole = true): string {
  const signs = [...words];
  let kept = "";
  let at = 0;
  while (at < signs.length) {
    const start = at;
    let end = at;
    let digits = 0;
    const isStart = (sign: string) => isDigit(sign) || sign === "+" || sign === "(";
    if (isStart(signs[at] ?? "")) {
      for (let next = at; next < signs.length; next++) {
        const sign = signs[next] ?? "";
        if (isDigit(sign)) {
          digits++;
          end = next + 1;
        } else if (!BETWEEN_DIGITS.has(sign) && !(next === start && sign === "+")) break;
      }
    }
    if (end === start) {
      kept += signs[at] ?? "";
      at++;
      continue;
    }
    const run = signs.slice(start, end);
    const from = isWhole ? 0 : run.lastIndexOf(" ");
    kept +=
      digits < LEAST_DIGITS
        ? run.join("")
        : run.map((sign, i) => (sign === " " && i >= from ? "\u00a0" : sign)).join("");
    at = end;
  }
  return kept;
}

/**
 * A time in words, with its AM or PM on the same line. Give it what the phone wrote of a date or a
 * time, and nothing that they typed. Some phones put a narrow space there, which some fonts lack.
 */
export const keepTime = (words: string): string =>
  words.replace(/\s/g, " ").replace(/ (?=[ap]\.?m\b)/gi, "\u00a0");
