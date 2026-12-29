"use client";

import { type CopyKey } from "@familia/copy";

import { joinTokens, useLinkToken, WELL_FORMED } from "@/lib/link-token";

// The secret of a link to join a family. How it is kept is in link-token.ts.

export const useJoinToken = () => useLinkToken(joinTokens);

/** The token of a link that was scanned or pasted, or why it is none of ours. */
function look(text: string): { token: string } | { problem: CopyKey } {
  const trimmed = text.trim();
  if (!URL.canParse(trimmed) || !/^https?:$/.test(new URL(trimmed).protocol)) {
    return { problem: "join.notALink" };
  }
  const { origin, pathname, hash } = new URL(trimmed);
  if (origin !== window.location.origin) return { problem: "join.otherSite" };
  const token = hash.slice(1);
  if (pathname !== "/join" || !WELL_FORMED.test(token)) return { problem: "join.notAFamilyLink" };
  return { token };
}

/** The token of a link to join a family on this very site. Null for any other text. */
export function readJoinLink(text: string): string | null {
  const found = look(text);
  return "token" in found ? found.token : null;
}

/** What to say when `readJoinLink` gives null. It repeats nothing of the text. */
export function whyNoJoinLink(text: string): CopyKey {
  const found = look(text);
  return "problem" in found ? found.problem : "join.notAFamilyLink";
}
