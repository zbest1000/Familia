// The secret in a link of ours that was scanned or pasted. Anything else is refused: it is never
// opened, and what we say about it repeats nothing of it.

import { t, type CopyKey } from "@familia/copy";

import { OUR_ORIGINS } from "./website";

/** What kind of link: the page of our website that it opens. */
export type LinkPath = "/join" | "/guardian";

export type LinkProblem =
  | "none"
  | "notALink"
  | "otherSite"
  /** Ours, but for something else. */
  | "otherPage"
  /** The right page, without the whole secret. */
  | "cutOff";

const WHY: Record<LinkPath, Record<LinkProblem, CopyKey>> = {
  "/join": {
    none: "join.noLink",
    notALink: "join.notALink",
    otherSite: "join.otherSite",
    otherPage: "join.notAFamilyLink",
    cutOff: "join.cutOff",
  },
  "/guardian": {
    none: "join.noLink",
    notALink: "phone.teen.notALink",
    otherSite: "phone.teen.otherSite",
    otherPage: "phone.teen.notALink",
    cutOff: "join.cutOff",
  },
};

/** Our own message has a sentence before the link, and people paste all of it. */
function linkIn(text: string): string {
  const [link, ...others] = text.match(/(?<!\S)https?:\/\/\S+/gi) ?? [];
  return link && others.length === 0 ? link : text;
}

/** 32 random bytes as the API writes them. */
const WHOLE = /^[A-Za-z0-9_-]{43}$/;

function urlOf(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

export function readLink(
  text: string,
  path: LinkPath,
): { token: string } | { problem: LinkProblem } {
  const trimmed = linkIn(text.trim());
  if (!trimmed) return { problem: "none" };
  const start = trimmed.slice(0, 8).toLowerCase();
  const url = start.startsWith("https://") || start.startsWith("http://") ? urlOf(trimmed) : null;
  if (!url) return { problem: "notALink" };
  const { origin, pathname, hash } = url;
  if (!OUR_ORIGINS.includes(origin)) return { problem: "otherSite" };
  if (pathname !== path) return { problem: "otherPage" };
  const token = hash.slice(1);
  return WHOLE.test(token) ? { token } : { problem: "cutOff" };
}

/** What to say then. */
export const whyNoLink = (problem: LinkProblem, path: LinkPath): string =>
  // eslint-disable-next-line security/detect-object-injection -- two fixed sets of names
  t("en", WHY[path][problem]);
