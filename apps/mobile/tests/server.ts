// An API that answers what a test says, behind the real client: what the screens hear when it
// refuses is then what the client makes of it.

import { FamiliaClient } from "@familia/sdk";

/** A status and a body, or "lost": it may have worked, and no answer came. */
type Answer = [status: number, body: unknown] | "lost";
type Route = Answer | ((body: Record<string, unknown>) => Answer);

const routes = new Map<string, Route>();
export const sent: { what: string; body: Record<string, unknown> }[] = [];

/** `what` is such as "GET health/conditions". */
export const answers = (what: string, route: Route) => void routes.set(what, route);
export const sentTo = (what: string) =>
  sent.filter((one) => one.what === what).map(({ body }) => body);
export function forgetAll() {
  routes.clear();
  sent.length = 0;
}

/** What `fetch` does here. Also for a test with the real client of the app. */
export async function serve(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input instanceof URL ? input.href : input, init);
  const path = new URL(request.url).pathname.slice(1);
  const what = `${request.method} ${path}`;
  const text = request.method === "GET" ? "" : await request.text();
  const body = text.startsWith("{") ? (JSON.parse(text) as Record<string, unknown>) : {};
  sent.push({ what, body });
  const route = routes.get(what) ?? [404, { error: "not_found" }];
  const answer = typeof route === "function" ? route(body) : route;
  if (answer === "lost") throw new TypeError("Network request failed");
  return Response.json(answer[1], { status: answer[0] });
}

export const api = new FamiliaClient({
  baseUrl: "http://api.test",
  getAuthToken: () => null,
  fetch: serve,
});
