// The texts that people agree to. Each agreement is stored with the version of its text.
//
// These are drafts for testers. A privacy lawyer writes the real ones. Until then, say
// only what the app does today, and check each sentence against the code.
//
// To change a text, give it a new version and add the old one to EARLIER. Set `asksAgain`
// if people must agree to the new one before they go on.

import { APP_NAME } from "./app-name.js";

export type ConsentKind = "terms" | "health_data" | "family_name_age";

type Version = { version: string; asksAgain: boolean };
type LegalText = Version & { draft: boolean; title: string; body: string[] };

export const LEGAL: Record<ConsentKind, LegalText> = {
  terms: {
    version: "2026-12-26",
    draft: true,
    asksAgain: true,
    title: `Using ${APP_NAME}`,
    body: [
      `${APP_NAME} is a place to keep your own health records. It is still being tested, so use made-up data only.`,
      "It doesn't give medical advice, and it can't tell you what you have or how to treat it. It doesn't check that what you enter is right. For questions about your health, talk to a doctor. In an emergency, call your local emergency number.",
      "Other people who use the app can't see your health records. If you write a family alert, the people you send it to can read it.",
      "We don't sell your data. There are no ads and no trackers.",
      "You can't yet delete your account or download all your data in the app.",
    ],
  },
  health_data: {
    version: "2026-12-26",
    draft: true,
    asksAgain: true,
    title: "Keeping your health data",
    body: [
      "We keep what you enter and upload, such as conditions, medications, check-ins and documents, and the text we read from your documents. We keep it to show it to you, and to make a summary for your doctor when you ask for one.",
      "We also keep your name, your email address, your birth date if you gave it, the devices you sign in with and their internet addresses, and a log of what was done with your data.",
      "We use these to sign you in, to tell you about a new device, to put your name on the summary for your doctor, and to show you what happened.",
      "Other companies store the data and send our emails for us. We don't sell your health data, and we don't use it for ads.",
      "HIPAA is the US law that makes hospitals and insurers protect health records. It generally doesn't cover records that you put into an app like this one.",
      "A court can order us to hand over your data.",
    ],
  },
  family_name_age: {
    version: "2026-12-26",
    draft: true,
    asksAgain: true,
    title: "Your name and age in a family",
    body: [
      "Everyone in the family sees your name and your age in years. So do people who join later.",
      "The person who created the family sees both before they decide whether you can join.",
      "Members don't see your birth date, email address, country, health records or other families.",
      "If you change your name or birth date, the family sees the change. If you leave, the others can see for 30 days that you are no longer in the family.",
    ],
  },
};

/** The versions before the ones above, oldest first. */
const EARLIER: Record<ConsentKind, Version[]> = {
  terms: [],
  health_data: [],
  family_name_age: [],
};

const VERSIONS: Record<ConsentKind, Version[]> = {
  terms: [...EARLIER.terms, LEGAL.terms],
  health_data: [...EARLIER.health_data, LEGAL.health_data],
  family_name_age: [...EARLIER.family_name_age, LEGAL.family_name_age],
};

/**
 * Which agreements still count. One to an older version does, unless a later version asks
 * again. Leave out the ones that the person has withdrawn.
 */
export function currentConsents(
  accepted: { kind: ConsentKind; version: string }[],
  versions: Record<ConsentKind, Version[]> = VERSIONS,
): Record<ConsentKind, "current" | "missing"> {
  const state = (kind: ConsentKind, history: Version[]) => {
    // Everything from the last version that asks again.
    const from = history.map(({ asksAgain }) => asksAgain).lastIndexOf(true);
    const enough = history.slice(Math.max(from, 0)).map(({ version }) => version);
    const agreed = accepted.some((a) => a.kind === kind && enough.includes(a.version));
    return agreed ? "current" : "missing";
  };
  return {
    terms: state("terms", versions.terms),
    health_data: state("health_data", versions.health_data),
    family_name_age: state("family_name_age", versions.family_name_age),
  };
}

/** Stops a server that would ask people to agree to a draft, unless only testers use it. */
export function refuseDrafts({ testersOnly }: { testersOnly: boolean }): void {
  const drafts = Object.entries(LEGAL).filter(([, { draft }]) => draft);
  if (testersOnly || drafts.length === 0) return;
  const kinds = drafts.map(([kind]) => kind).join(", ");
  throw new Error(
    `Refusing to start: these legal texts are drafts: ${kinds}. ` +
      "Only for testers with made-up data, set TESTERS_ONLY=1",
  );
}
