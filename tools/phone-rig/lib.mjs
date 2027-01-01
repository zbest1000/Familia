// Shared by the rig's scripts: where things are, the Embody client, state.json and the credit ledger.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const RIG = dirname(fileURLToPath(import.meta.url));
export const REPO = process.env.FAMILIA_REPO ?? "/home/user/Familia";
export const SRC = join(RIG, "src");
export const BUILD = join(RIG, "build");
export const SHOTS = join(RIG, "shots");
export const STATE = join(RIG, "state.json");
const LEDGER = join(RIG, "credits.jsonl");
const SDK = process.env.EMBODY_SDK ?? resolve(RIG, "../embody/node_modules/@testmuai/embody-sdk");

/** Credentials are added by this machine's proxy. Elsewhere, set the real ones in the environment. */
export async function embody() {
  if (!process.env.NODE_USE_ENV_PROXY && process.env.HTTPS_PROXY) {
    throw new Error("Start the rig with ./rig <command>: it sets what the proxy needs");
  }
  const { Client } = await import(pathToFileURL(join(SDK, "dist/index.js")).href);
  return new Client();
}

export const readState = () => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : null);
export function writeState(state) {
  writeFileSync(`${STATE}.new`, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  chmodSync(`${STATE}.new`, 0o600);
  renameSync(`${STATE}.new`, STATE);
}
export const forgetState = () => rmSync(STATE, { force: true });

/** The state of a server that is up, or an error that says what to do. */
export function serverState() {
  const state = readState();
  if (state?.status !== "up") throw new Error("No server is up. Run: ./rig server-up");
  if (Date.parse(state.expiresAt) < Date.now())
    throw new Error(
      "The server has ended by its time limit. Run: ./rig server-down && ./rig server-up",
    );
  return state;
}

/** Ends a lease and notes what it cost. Safe to repeat. */
export async function release(client, id, what) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const { view } = await client.leases.release(id);
      const line = {
        at: new Date().toISOString(),
        what,
        lease: id,
        state: view.state,
        credits: view.credits_used ?? null,
      };
      // Two commands can end the same lease, and it costs once.
      const known = existsSync(LEDGER) ? readFileSync(LEDGER, "utf8") : "";
      if (!known.includes(`"${id}"`)) appendFileSync(LEDGER, `${JSON.stringify(line)}\n`);
      return line;
    } catch (err) {
      if (err.code === "NOT_FOUND" || err.code === "LEASE_ENDED")
        return { what, lease: id, state: "already ended", credits: null };
      if (attempt === 4)
        throw new Error(
          `Could not release ${what} ${id}: ${err.code}. It ends by its own time limit; run ./rig server-down again`,
        );
      await sleep(3000 * attempt);
    }
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const say = (...words) => console.log(new Date().toISOString().slice(11, 19), ...words);

export function run(command, args, options = {}) {
  const done = spawnSync(command, args, { stdio: "inherit", ...options });
  if (done.status !== 0)
    throw new Error(
      `${command} ${args.slice(0, 3).join(" ")} … failed (${done.status ?? done.signal})`,
    );
  return done.stdout?.toString() ?? "";
}

/** A command on a leased machine; throws unless it works. */
export async function on(lease, command, timeoutSeconds = 60) {
  const r = await lease.process.exec(command, { timeoutSeconds });
  if (r.exit_code !== 0 || r.timed_out) {
    throw new Error(
      `On the lease, failed (${r.timed_out ? "timed out" : r.exit_code}): ${command.slice(0, 80)}\n${(r.stdout + r.stderr).slice(-3000)}`,
    );
  }
  return r.stdout;
}

const git = (...args) => run("git", args, { stdio: ["ignore", "pipe", "inherit"] }).trim();
const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
};

let isMine = false;
/** One command at a time may use rig/src and rig/build: two would build each other's code. */
function lock() {
  if (isMine) return;
  mkdirSync(BUILD, { recursive: true });
  const file = join(BUILD, "lock");
  for (;;) {
    try {
      writeFileSync(file, String(process.pid), { flag: "wx" });
      break;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
    }
    const pid = Number(readFileSync(file, "utf8"));
    if (pid && isAlive(pid))
      throw new Error(
        `Another command of the rig is running (process ${pid}). Wait for it, or stop it`,
      );
    rmSync(file, { force: true });
  }
  isMine = true;
  process.on("exit", () => rmSync(file, { force: true }));
}

const PATCH = join(BUILD, "applied.patch");
/** Takes a patch out of rig/src again, also one that an interrupted command left there. */
function unpatch() {
  if (!existsSync(PATCH)) return;
  const isIn =
    spawnSync("git", ["-C", SRC, "apply", "--reverse", "--check", PATCH], { stdio: "ignore" })
      .status === 0;
  if (isIn) git("-C", SRC, "apply", "--reverse", PATCH);
  rmSync(PATCH);
}

/** Runs `work` with a patch in rig/src. */
export function withPatch(file, work) {
  // Noted first, so that the next command can clean up whatever happens from here on.
  writeFileSync(PATCH, readFileSync(file));
  try {
    git("-C", SRC, "apply", PATCH);
    return work();
  } finally {
    unpatch();
  }
}

/** Puts rig/src at a commit, exactly, with its packages. Returns the commit's ID. Never touches REPO's own files. */
export function checkout(commit) {
  lock();
  const sha = git("-C", REPO, "rev-parse", "--verify", `${commit}^{commit}`);
  if (!existsSync(join(SRC, ".git"))) git("-C", REPO, "worktree", "add", "--detach", SRC, sha);
  unpatch();
  // Always, also at the same commit: what is built from here is kept as that commit's.
  if (git("-C", SRC, "status", "--porcelain"))
    throw new Error(
      `${SRC} has changes of its own. Save them first (git diff), then: git -C ${SRC} checkout . && git -C ${SRC} clean -fd`,
    );
  if (git("-C", SRC, "rev-parse", "HEAD") !== sha) git("-C", SRC, "checkout", "--detach", sha);
  const marker = join(BUILD, "packages-for");
  if (!existsSync(marker) || readFileSync(marker, "utf8") !== sha) {
    say("installing and building the packages for", sha.slice(0, 8));
    const env = { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1", EXPO_PUBLIC_ENV: "development" };
    delete env.NODE_ENV;
    const log = { cwd: SRC, env, stdio: ["ignore", "ignore", "inherit"] };
    run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], log);
    run(
      "pnpm",
      [
        "turbo",
        "run",
        "build",
        "--filter=@familia/api...",
        "--filter=@familia/mobile^...",
        "--concurrency=2",
        // In a worktree its cache would go to REPO.
        `--cache-dir=${join(BUILD, "turbo")}`,
      ],
      log,
    );
    mkdirSync(BUILD, { recursive: true });
    writeFileSync(marker, sha);
  }
  return sha;
}

export function option(name, otherwise) {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? otherwise : process.argv[at + 1];
}

const PART = 8 * 1024 * 1024;

/** Sends a file in parts, checks it at the other end, and runs what `unpack` makes of its path there. */
export async function send(lease, file, folder, unpack) {
  const data = readFileSync(file);
  const to = `${folder}/${basename(file)}`;
  const parts = Array.from({ length: Math.ceil(data.length / PART) }, (_, i) => i);
  const next = parts.values();
  await on(lease, `mkdir -p ${folder}`);
  await Promise.all(
    [0, 1, 2, 3].map(async () => {
      for (const i of next) {
        const part = new Uint8Array(data.subarray(i * PART, (i + 1) * PART));
        for (let attempt = 1; ; attempt += 1) {
          try {
            await lease.fs.write(`${to}.${String(i).padStart(4, "0")}`, part);
            break;
          } catch (err) {
            if (attempt === 4) throw err;
          }
        }
      }
    }),
  );
  const sum = createHash("sha256").update(data).digest("hex");
  await on(
    lease,
    `cat ${to}.???? > ${to} && rm ${to}.???? && [ "$(sha256sum < ${to} | cut -c1-64)" = ${sum} ] && ${unpack(to)} && rm ${to}`,
    240,
  );
  say("sent", basename(file), `${Math.round(data.length / 1e6)} MB`);
}

/** Made up, and at example.com, which belongs to nobody. */
export const madeUpPerson = () => ({
  email: `rosa.${randomBytes(3).toString("hex")}@example.com`,
  firstName: "Rosa",
  lastName: "Testperson",
});
