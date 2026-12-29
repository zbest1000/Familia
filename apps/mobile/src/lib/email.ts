/** A line may end here, and nothing is seen of it. */
const MAY_BREAK = "\u200b";
/** And here it may not. */
const HOLDS = "\u2060";

/**
 * An email address that goes on in the next line only after its "@", and not at every dot. Only to
 * look at: give the address itself to a screen reader, and to whatever is copied or sent.
 */
export const emailToRead = (email: string): string =>
  email.replace(/[.\-_+]/g, (sign) => HOLDS + sign + HOLDS).replace("@", `@${MAY_BREAK}`);
