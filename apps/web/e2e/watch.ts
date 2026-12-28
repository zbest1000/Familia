// What pages ask for, and what the policy refuses in them.

import type { BrowserContext } from "@playwright/test";

export type Refusal = { directive: string; blocked: string };

/** Everything that this context asks for, and all that the policy refuses in it. */
export async function watch(
  context: BrowserContext,
): Promise<{ urls: string[]; refused: Refusal[] }> {
  const urls: string[] = [];
  const refused: Refusal[] = [];
  context.on("request", (req) => urls.push(req.url()));
  context.on("weberror", (err) =>
    refused.push({ directive: "error", blocked: String(err.error()) }),
  );
  await context.exposeFunction("reportRefusal", (r: Refusal) => void refused.push(r));
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      const report = (window as unknown as { reportRefusal: (r: object) => void }).reportRefusal;
      report({ directive: e.effectiveDirective, blocked: e.blockedURI || e.sourceFile });
    });
  });
  return { urls, refused };
}

export const strangers = (urls: string[], site: string) =>
  urls.filter(
    (url) => new URL(url).origin !== site && !/^(blob:http:\/\/localhost|data:)/.test(url),
  );
