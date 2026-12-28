// The linter refuses a link that would load a new page of ours, because what someone typed is
// only in the memory of this one.

import { createRequire } from "node:module";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

type Result = { messages: { ruleId: string | null; fatal?: boolean }[] };
type Linter = { lintText: (code: string, options: { filePath: string }) => Promise<Result[]> };
// ESLint 8 has no types of its own.
const { ESLint } = createRequire(__filename)("eslint") as {
  ESLint: new (options: { cwd: string }) => Linter;
};

const WEB_ROOT = join(__dirname, "..");
const RULE = "no-restricted-syntax";

const refuses = async (eslint: Linter, link: string, file = "src/lib/said.tsx") => {
  const code = `export const X = ({ href, more }: any) => ${link};\n`;
  const [result] = await eslint.lintText(code, { filePath: join(WEB_ROOT, file) });
  expect(result?.messages.filter((m) => m.fatal)).toEqual([]);
  return result?.messages.some((m) => m.ruleId === RULE);
};

test("only links that clearly lead elsewhere may be a plain <a>", async () => {
  const eslint = new ESLint({ cwd: WEB_ROOT });
  for (const link of [
    '<a href="/home">x</a>',
    '<a href={"/home"}>x</a>',
    "<a href={`/legal/${more}`}>x</a>",
    '<a href="home">x</a>',
    '<a href="?add=1">x</a>',
    "<a href={href}>x</a>",
    "<a href={more.href}>x</a>",
    "<a href={more()}>x</a>",
    '<a href={more ? "/home" : "/me"}>x</a>',
    '<a href={"/legal/" + more}>x</a>',
    "<a href={`${more}/x`}>x</a>",
    "<a {...more}>x</a>",
    '<a href="https://example.com" {...more}>x</a>',
  ]) {
    expect(await refuses(eslint, link), link).toBe(true);
  }
  for (const link of [
    "<a href={`mailto:${more}`}>x</a>",
    '<a href="https://example.com">x</a>',
    '<a href="#content">x</a>',
    '<b {...more} title="/home" />',
  ]) {
    expect(await refuses(eslint, link), link).toBe(false);
  }
  expect(await refuses(eslint, "<a href={href}>x</a>", "src/lib/new-page-link.tsx")).toBe(false);
});
