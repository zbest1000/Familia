// Families, made with the requests that the pages send, for tests about what comes after.

import { LEGAL } from "@familia/copy";
import { expect, type Browser, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { fromPage, signUp } from "./people";

const accept = { family_name_age: LEGAL.family_name_age.version };

/** Sends a request from this page, for whoever is signed in there. */
export async function send<T = unknown>(
  page: Page,
  method: string,
  path: string,
  body?: object,
): Promise<T> {
  const headers = { ...(await fromPage(page)), "Content-Type": "application/json" };
  const answer = await page.evaluate(
    async ([url, init]) => {
      const res = await fetch(url, init);
      return { ok: res.ok, status: res.status, text: await res.text() };
    },
    [`/api/${path}`, { method, headers, ...(body && { body: JSON.stringify(body) }) }] as const,
  );
  expect(answer.ok, `${method} ${path}: ${answer.status} ${answer.text}`).toBe(true);
  return (answer.text ? JSON.parse(answer.text) : null) as T;
}

export type Family = { id: string; name: string; url: string };

export async function makeFamily(creator: Page, name: string): Promise<Family> {
  const { id } = await send<{ id: string }>(creator, "POST", "families", { name, accept });
  const { url } = await send<{ url: string }>(creator, "POST", `families/${id}/link`);
  return { id, name, url };
}

export const tokenOf = (url: string) => new URL(url).hash.slice(1);

export const ask = (page: Page, { url }: Family) =>
  send<{ requestId: string }>(page, "POST", "families/requests", { token: tokenOf(url), accept });

export async function join(creator: Page, page: Page, family: Family): Promise<void> {
  const { requestId } = await ask(page, family);
  await send(creator, "POST", `families/${family.id}/requests/${requestId}`, { approve: true });
}

/** Someone else, in a browser of their own. */
export async function someone(browser: Browser, email: string, firstName: string): Promise<Page> {
  const page = await browser.newPage({ baseURL: WEB });
  await signUp(page, email, firstName);
  return page;
}

/** A family of these people. The page of the test belongs to its creator, Ada. */
export async function familyOf(
  page: Page,
  browser: Browser,
  name: string,
  others: string[],
): Promise<{ family: Family; pages: Page[] }> {
  const id = name.toLowerCase().replaceAll(/\W+/g, "-");
  await signUp(page, `${id}-ada@example.com`);
  const family = await makeFamily(page, name);
  const pages: Page[] = [];
  for (const first of others) {
    const other = await someone(browser, `${id}-${first.toLowerCase()}@example.com`, first);
    await join(page, other, family);
    pages.push(other);
  }
  return { family, pages };
}

export const idOf = async (page: Page) => (await send<{ id: string }>(page, "GET", "users/me")).id;
