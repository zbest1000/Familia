import { hasHiddenCharacters, withoutHiddenCharacters } from "@familia/domain";

/** For a browser from before 2023, which doesn't know the rule in @familia/domain. */
const TURNING = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
/** Letters that are written from right to left. */
const RIGHT_TO_LEFT =
  /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;

/** Whether the API would refuse this name. If this browser can't tell, the API still does. */
export function isHiddenIn(name: string): boolean {
  try {
    return hasHiddenCharacters(name.trim());
  } catch {
    return false;
  }
}

function clean(text: string): string {
  try {
    return withoutHiddenCharacters(text);
  } catch {
    return text.replace(TURNING, "");
  }
}

/**
 * A name as it can stand inside a sentence: without the marks that a name from before could
 * have, and kept apart if it is written from the right, as <bdi> does. These are characters
 * and not an element, because names are also in labels, in lists to choose from and in texts.
 */
export function shownName(name: string): string {
  const text = clean(name);
  return RIGHT_TO_LEFT.test(text) ? `\u2068${text}\u2069` : text;
}

export const fullName = (person: { firstName: string | null; lastName: string | null }) =>
  shownName([person.firstName, person.lastName].filter(Boolean).join(" "));

/** What families and the people in them are called in the API's answers. */
const NAMES = new Set(["firstName", "lastName", "creatorFirstName", "familyName", "name"]);
const ABOUT_FAMILIES = /\/api\/(families|family|blocks|guardians)(\/|\?|$)/;

/**
 * `fetch` for the API client. Names of other people and of families arrive ready to be shown,
 * so that no page can forget it. This person's own name isn't among them: they can edit it.
 */
export async function fetchWithShownNames(
  request: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(request, init);
  const url = request instanceof Request ? request.url : String(request);
  if (!response.ok || response.status === 204 || !ABOUT_FAMILIES.test(url)) return response;
  const text = await response.text();
  const { status, statusText, headers } = response;
  return new Response(text && withShownNames(text), { status, statusText, headers });
}

function withShownNames(json: string): string {
  try {
    const shown: unknown = JSON.parse(json, (key, value: unknown) => {
      if (typeof value !== "string") return value;
      if (NAMES.has(key)) return shownName(value);
      // Our sentence about an alert, with the sender's name in it.
      return key === "renderedMessage" ? clean(value) : value;
    });
    return JSON.stringify(shown);
  } catch {
    // Not from the API. Whoever asked says that it failed.
    return json;
  }
}
