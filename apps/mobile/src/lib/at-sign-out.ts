// What the app keeps on this phone about a person, besides their session. All of it goes when they
// sign out or the session ends. There is only this one way: api.ts takes it, and if something
// could not be removed, takes it again at the next start, before anything is shown.

import { removeCardCopy } from "./me/card-copy";

/**
 * "signedOut": they did it on this phone. "ended": by itself, or from another device. The same person
 * may come back then, so what they marked on a watch and could not be sent yet waits for them.
 */
export type WhyOver = "signedOut" | "ended";

/** Fails if something may still be there. `userId` is null if the phone no longer knows it. */
type Forget = (userId: string | null, why: WhyOver) => Promise<void>;

/** The copy of the emergency card is always here: it opens before the rest of the app is there. */
const all = new Set<Forget>([removeCardCopy]);

/** For a feature that keeps something. Call it once, beside the code that keeps it. */
export const atSignOut = (forget: Forget): void => void all.add(forget);

/** Removes what every feature keeps, also if one of them can't. Fails if one couldn't. */
export async function forgetAll(userId: string | null, why: WhyOver): Promise<void> {
  const done = await Promise.allSettled([...all].map((forget) => forget(userId, why)));
  if (done.some(({ status }) => status === "rejected")) throw new Error("something is left");
}
