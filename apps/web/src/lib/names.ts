import { hasHiddenCharacters, shownName } from "@familia/domain";
import { isAboutFamilies, shownNamesIn } from "@familia/records";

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
  if (!response.ok || response.status === 204 || !isAboutFamilies(url)) return response;
  const text = await response.text();
  const { status, statusText, headers } = response;
  return new Response(shownNamesIn(url, text), { status, statusText, headers });
}
