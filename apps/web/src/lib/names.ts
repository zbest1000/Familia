import { cleanText, hasHiddenCharacters, shownName } from "@familia/domain";

export { shownName };

/** Whether the API would refuse this name. If this browser can't tell, the API still does. */
export function isHiddenIn(name: string): boolean {
  try {
    return hasHiddenCharacters(name.trim());
  } catch {
    return false;
  }
}

export const fullName = (person: { firstName: string | null; lastName: string | null }) =>
  shownName([person.firstName, person.lastName].filter(Boolean).join(" "));

/** What families and the people in them are called in the API's answers. */
const NAMES = new Set(["firstName", "lastName", "creatorFirstName", "familyName", "name"]);
const ABOUT_FAMILIES = /\/api\/(families|family|blocks|sharing)(\/|\?|$)/;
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
      return key === "renderedMessage" ? cleanText(value) : value;
    });
    return JSON.stringify(shown);
  } catch {
    // Not from the API. Whoever asked says that it failed.
    return json;
  }
}
