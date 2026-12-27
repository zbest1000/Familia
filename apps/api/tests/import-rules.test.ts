// The lint rules in .eslintrc.cjs that keep database access in two services.
// Each snippet replaces the text of a real file, so that file's rules apply.

import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";

import { expect, it } from "vitest";

const API_ROOT = join(__dirname, "..");

type Message = { ruleId: string | null; message: string; fatal?: boolean };
type Linter = {
  lintText(code: string, options: { filePath: string }): Promise<{ messages: Message[] }[]>;
};
// ESLint 8 ships no types, so this declares the part used here.
const { ESLint } = createRequire(__filename)("eslint") as {
  ESLint: new (options: { cwd: string }) => Linter;
};
const eslint = new ESLint({ cwd: API_ROOT });

const VAULT = "src/vault/vault.service.ts";
const AUTH = "src/auth/auth.types.ts";
const HEALTH = "src/health/health.module.ts";
const SWEEP = "src/sweep/sweep.module.ts";
const SCRIPT = "src/scripts/mark-sensitive.ts";
const USER_DB = "src/common/user-db.service.ts";
const SYSTEM_DB = "src/common/system-db.service.ts";
const SYSTEM_DB_MODULE = "src/common/system-db.module.ts";

async function restrictions(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(API_ROOT, file) });
  const fatal = result?.messages.find((m) => m.fatal);
  if (!result || fatal) throw new Error(`could not lint ${file}: ${fatal?.message}`);
  return result.messages
    .filter((m) => m.ruleId?.startsWith("no-restricted-"))
    .map((m) => m.message);
}

const SERVICE = "../common/system-db.service";
const MODULE = "../common/system-db.module";
const IMPORT_SERVICE = `import { SystemDbService } from "${SERVICE}";\n`;
const IMPORT_MODULE = `import { SystemDbModule } from "${MODULE}";\n`;
const IMPORT_CLIENT = `import { PrismaClient } from "@prisma/client";\n`;

it.each([
  // Any module: the sign-in connection
  [VAULT, `${IMPORT_SERVICE}export const x = [SystemDbService];`],
  [VAULT, `import { SystemDbService } from "${SERVICE}.js";`],
  [VAULT, `import { SystemDbModule } from "${MODULE}";`],
  [VAULT, `import { SystemDbModule } from "${MODULE}.js";`],
  [VAULT, `import * as s from "${SERVICE}";`],
  [VAULT, `export { SystemDbService } from "${SERVICE}";`],
  [VAULT, `export const load = () => import("${SERVICE}");`],
  [VAULT, `export const load = () => import("${SERVICE}.js");`],
  [VAULT, `export const load = () => import("${MODULE}");`],
  [VAULT, `export const load = () => import(\`${MODULE}\`);`],
  [VAULT, `export const load = (name: string) => import(name);`],
  [VAULT, `export const s = require("${SERVICE}");`],
  [VAULT, `import s = require("${SERVICE}");`],
  // Any module: a Prisma client of its own
  [VAULT, IMPORT_CLIENT],
  [VAULT, `import p from "@prisma/client";`],
  [VAULT, `import { default as p } from "@prisma/client";`],
  [VAULT, `import * as p from "@prisma/client";`],
  [VAULT, `export * from "@prisma/client";`],
  [VAULT, `export { PrismaClient } from "@prisma/client";`],
  [VAULT, `import { PrismaClient } from "@prisma/client/index";`],
  [VAULT, `import { PrismaClient } from "@prisma/client/index.js";`],
  [VAULT, `import { PrismaClient } from "@prisma/client/default";`],
  [VAULT, `import { PrismaClient } from ".prisma/client";`],
  [VAULT, `export const load = () => import("@prisma/client");`],
  [VAULT, `export const load = () => import("@prisma/client/index");`],
  [AUTH, IMPORT_CLIENT],
  [AUTH, `import p from "@prisma/client";`],
  [HEALTH, `export { PrismaClient } from "@prisma/client";`],
  // Any module: the client inside a service
  [VAULT, `export const x = (db: Record<string, unknown>) => db["client"];`],
  [VAULT, `export const x = (auth: Record<string, unknown>) => auth["db"];`],
  // The API: a script that connects as the database owner
  [VAULT, `import { markSensitive } from "../scripts/mark-sensitive";`],
  [AUTH, `import { markSensitive } from "../scripts/mark-sensitive";`],
  [SCRIPT, IMPORT_SERVICE],
  // auth/, health/ and sweep/ may use the sign-in connection, but not pass it on
  ...[AUTH, HEALTH, SWEEP].flatMap((file) => [
    [file, `export { SystemDbService } from "${SERVICE}";`],
    [file, `export { SystemDbService as Db } from "${SERVICE}";`],
    [file, `export * from "${SERVICE}";`],
    [file, `export * as db from "${SERVICE}.js";`],
    [file, `export { SystemDbModule } from "${MODULE}";`],
    [file, `${IMPORT_SERVICE}export { SystemDbService };`],
    [file, `${IMPORT_SERVICE}export default SystemDbService;`],
    [file, `${IMPORT_SERVICE}export const Db = SystemDbService;`],
    [file, `${IMPORT_SERVICE}export class Db extends SystemDbService {}`],
    [file, `import { SystemDbService as S } from "${SERVICE}";\nexport { S };`],
    [file, `import * as s from "${SERVICE}";\nexport { s };`],
    [file, `${IMPORT_MODULE}export { SystemDbModule };`],
    [file, `${IMPORT_MODULE}export const M = { exports: [SystemDbModule] };`],
    [file, `export const load = () => import("${SERVICE}");`],
  ]),
  // The database services themselves export nothing else
  ...[USER_DB, SYSTEM_DB, SYSTEM_DB_MODULE].flatMap((file) => [
    [file, `export { PrismaClient } from "@prisma/client";`],
    [file, `export * from "@prisma/client";`],
    [file, `${IMPORT_CLIENT}export { PrismaClient };`],
    [file, `${IMPORT_CLIENT}export default PrismaClient;`],
    [file, `${IMPORT_CLIENT}export const Client = PrismaClient;`],
    [file, `${IMPORT_CLIENT}export class Other extends PrismaClient {}`],
  ]),
])("%s must not contain: %s", async (file, code) => {
  expect(await restrictions(file as string, code as string)).not.toEqual([]);
});

it.each([
  [VAULT, `import { Prisma, type VaultDocument } from "@prisma/client";`],
  [VAULT, `import { UserDbService } from "../common/user-db.service";`],
  [VAULT, `export const load = () => import("node:fs");`],
  [VAULT, `export const x = (o: Record<string, unknown>) => o["title"];`],
  [AUTH, `${IMPORT_SERVICE}export class A { constructor(readonly db: SystemDbService) {} }`],
  [HEALTH, `${IMPORT_MODULE}export const m = { imports: [SystemDbModule] };`],
  [SCRIPT, IMPORT_CLIENT],
  [SWEEP, `${IMPORT_MODULE}export const m = { imports: [SystemDbModule] };`],
])("%s may contain: %s", async (file, code) => {
  expect(await restrictions(file, code)).toEqual([]);
});

it.each([
  USER_DB,
  SYSTEM_DB,
  SYSTEM_DB_MODULE,
  HEALTH,
  "src/health/health.controller.ts",
  "src/auth/auth.module.ts",
  "src/auth/auth.service.ts",
  VAULT,
])("%s passes as it is", async (file) => {
  expect(await restrictions(file, await readFile(join(API_ROOT, file), "utf8"))).toEqual([]);
});
