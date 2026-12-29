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
