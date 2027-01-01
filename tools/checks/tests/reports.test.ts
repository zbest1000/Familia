// Nothing in this project reports to the makers of its tools, whatever variables someone
// has set. Each tool is off unless it is started around the files that turn it off.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const tracked = (...patterns: string[]) =>
  execFileSync("git", ["ls-files", ...patterns], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);

/** The variables that `command` prints, when someone has them set to report. */
function variables(command: string[], names: string[]): Record<string, string | undefined> {
  const out = execFileSync(process.execPath, command, {
    cwd: ROOT,
    encoding: "utf8",
    env: { PATH: process.env.PATH, ...Object.fromEntries(names.map((name) => [name, ""])) },
  });
  const printed = JSON.parse(out) as Record<string, string>;
  return Object.fromEntries(names.map((name) => [name, printed[name]]));
}
const PRINT = "console.log(JSON.stringify(process.env))";

describe("reports to the makers of our tools", () => {
  it("are off for Turborepo, Expo and Prisma", () => {
    const names = ["TURBO_TELEMETRY_DISABLED", "EXPO_NO_TELEMETRY", "CHECKPOINT_DISABLE"];
    expect(variables(["tools/no-reports.mjs", "node", "-e", PRINT], names)).toEqual({
      TURBO_TELEMETRY_DISABLED: "1",
      EXPO_NO_TELEMETRY: "1",
      CHECKPOINT_DISABLE: "1",
    });
  });

  it("are off for Next.js, which reads its settings file however it is started", () => {
    const names = ["NEXT_TELEMETRY_DISABLED"];
    const read = `await import("./apps/web/next.config.mjs"); ${PRINT}`;
    expect(variables(["--input-type=module", "-e", read], names)).toEqual({
      NEXT_TELEMETRY_DISABLED: "1",
    });
  });

  it("stay off in every script", () => {
    const scripts = tracked("package.json", "*/package.json").flatMap((file) =>
      Object.entries(
        (JSON.parse(read(file)) as { scripts?: Record<string, string> }).scripts ?? {},
      ).map(([name, command]) => ({ file, name, command })),
    );
    const direct = scripts.filter(({ command }) => /(^|&& *)(turbo|expo|prisma) /.test(command));
    expect(direct).toEqual([]);
    // `pnpm turbo …` runs the script with that name, if there is one, not the tool itself.
    const named = scripts.filter(({ name }) => ["turbo", "expo", "prisma"].includes(name));
    expect(named.map(({ file, name }) => `${file} ${name}`).sort()).toEqual([
      "apps/api/package.json prisma",
      "apps/mobile/package.json expo",
      "package.json turbo",
    ]);
    for (const { command } of named) expect(command).toContain("tools/no-reports.mjs ");
  });

  it("stay off in what CI, the images and the instructions run", () => {
    const files = tracked("*.yml", "*.yaml", "*.sh", "*Dockerfile", "*README.md", "*BUILD.md");
    expect(files.length).toBeGreaterThan(20);
    const around = files.filter((file) => /(exec|npx) (turbo|expo|prisma) /.test(read(file)));
    expect(around).toEqual([]);
  });

  it("are off in the image that migrates the database, which starts Prisma itself", () => {
    expect(read("deploy/k8s/10-migrate-job.yaml")).toContain(".bin/prisma migrate deploy");
    const runtime = read("apps/api/Dockerfile").split(" AS runtime")[1];
    expect(runtime).toMatch(/^(ENV)? +CHECKPOINT_DISABLE=1\b/m);
  });

  it("are off on Expo's build machines", () => {
    const { build } = JSON.parse(read("apps/mobile/eas.json")) as {
      build: Record<string, { env: Record<string, string> }>;
    };
    for (const profile of Object.values(build)) expect(profile.env.EXPO_NO_TELEMETRY).toBe("1");
  });
});

describe("What we changed in packages of others", () => {
  it("is copied into every image that installs the packages", () => {
    const { pnpm } = JSON.parse(read("package.json")) as {
      pnpm?: { patchedDependencies?: Record<string, string> };
    };
    if (!pnpm?.patchedDependencies) return;
    const installing = tracked("*Dockerfile").filter((file) => read(file).includes("pnpm install"));
    expect(installing.length).toBeGreaterThan(3);
    expect(installing.filter((file) => !read(file).includes("COPY patches ./patches"))).toEqual([]);
  });
});
