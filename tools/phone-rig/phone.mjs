// A leased Android emulator with the app, and what a script needs to walk its screens:
//
//   const phone = await open();              // leases, installs, starts the app
//   try {
//     await signIn(phone);                   // as the made-up account, up to Home
//     await phone.tap("Records");            // by text or label, or by ref ("@e7") from tree()
//     await phone.waitFor("Medications");
//     await phone.screenshot("records");     // shots/records.png, and records.txt with the tree
//     await phone.back();
//   } finally { await phone.close(); }
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { addressed, baseApk } from "./app-build.mjs";
import { codeAfter, mark } from "./codes.mjs";
import {
  BUILD,
  SHOTS,
  embody,
  forgetState,
  on,
  readState,
  release,
  say,
  serverState,
  sleep,
  writeState,
} from "./lib.mjs";
import { ADDRESS_ON_PHONE, filesForPhone, startServer } from "./on-phone.mjs";

export const APP = "com.familia.app";
const words = (text) =>
  (text ?? "")
    .replace(/[\u2066-\u2069]/g, "")
    .toLowerCase()
    .split(/\s+/)
    .join(" ")
    .trim();
const middle = ({ bounds: [left, top, right, bottom] }) => [
  Math.round((left + right) / 2),
  Math.round((top + bottom) / 2),
];

export class Phone {
  constructor(client, lease) {
    this.client = client;
    this.lease = lease;
  }

  /** What is on the screen: a list of { ref, role, text, desc, bounds, clickable, editable, … }. */
  async tree() {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return (await this.lease.ui.snapshot()).refs;
      } catch (err) {
        if (attempt === 5) throw err;
        await sleep(1000);
      }
    }
  }

  /** The best match for a text: the same words first, then the shortest that has them. */
  async find(target) {
    const refs = await this.tree();
    if (target.startsWith("@")) return refs.find(({ ref }) => ref === target);
    const wanted = words(target);
    const names = (r) => [words(r.text), words(r.desc)].filter(Boolean);
    const found = refs.filter((r) => names(r).some((n) => n.includes(wanted)));
    const rank = (r) =>
      (names(r).includes(wanted) ? 0 : 1) * 1e6 +
      (r.clickable ? 0 : 1e5) +
      Math.min(
        ...names(r)
          .filter((n) => n.includes(wanted))
          .map((n) => n.length),
      );
    return found.sort((a, b) => rank(a) - rank(b))[0];
  }

  /** Until one of these texts is there. Returns which one. */
  async waitFor(texts, { seconds = 20 } = {}) {
    const all = [texts].flat();
    const end = Date.now() + seconds * 1000;
    for (;;) {
      const there = (await this.tree()).flatMap((r) => [words(r.text), words(r.desc)]);
      const found = all.find((text) => there.some((t) => t.includes(words(text))));
      if (found !== undefined) return found;
      if (Date.now() > end) {
        await this.screenshot("failed");
        throw new Error(
          `Not on the screen after ${seconds} s: ${all.join(" / ")}. See shots/failed.png and .txt`,
        );
      }
      await sleep(400);
    }
  }

  /** Taps a text, a label or a ref. Waits for it, and with `scroll` looks for it further down. */
  async tap(target, { seconds = 10, scroll = false } = {}) {
    const end = Date.now() + seconds * 1000;
    for (;;) {
      const there = await this.find(target);
      if (there) {
        await this.lease.input.tap(...middle(there));
        await sleep(600);
        return there;
      }
      if (Date.now() > end) {
        await this.screenshot("failed");
        throw new Error(`Nothing to tap: ${target}. See shots/failed.png and .txt`);
      }
      if (scroll) await this.scroll("down");
      else await sleep(400);
    }
  }

  /** Types where the cursor is, or first taps the nth text field on the screen (from 0). */
  async type(text, { field } = {}) {
    if (field !== undefined) {
      const box = (await this.tree()).filter((r) => r.editable)[field];
      if (!box) throw new Error(`No text field ${field} on the screen`);
      await this.lease.input.tap(...middle(box));
      await sleep(800);
    }
    await this.lease.input.type(text);
    await sleep(300);
  }

  async scroll(way = "down") {
    const { width, height } = await this.lease.screen.size();
    const [from, to] = way === "down" ? [0.7, 0.3] : [0.3, 0.7];
    await this.lease.input.swipe(
      Math.round(width / 2),
      Math.round(height * from),
      Math.round(width / 2),
      Math.round(height * to),
      400,
    );
    await sleep(700);
  }

  async back() {
    await this.lease.input.key("back");
    await sleep(700);
  }

  /** Only if it is open: with it closed, Back would leave the screen. */
  async hideKeyboard() {
    const out = await this.shell("dumpsys input_method | grep -m1 mInputShown || true");
    if (out.includes("mInputShown=true")) await this.back();
  }

  async shell(command, seconds = 30) {
    return on(this.lease, command, seconds);
  }

  /** shots/<name>.png at full size, and the tree next to it. */
  async screenshot(name) {
    mkdirSync(SHOTS, { recursive: true });
    const { data, mimeType } = await this.lease.screen.screenshot();
    const file = join(SHOTS, `${name}.${mimeType === "image/jpeg" ? "jpg" : "png"}`);
    writeFileSync(file, data);
    const lines = (await this.tree()).map((r) =>
      [
        r.ref,
        r.role,
        JSON.stringify(r.text ?? r.desc ?? ""),
        r.clickable ? "tap" : "",
        r.editable ? "edit" : "",
        `[${r.bounds}]`,
      ]
        .filter(Boolean)
        .join(" "),
    );
    writeFileSync(join(SHOTS, `${name}.txt`), `${lines.join("\n")}\n`);
    say("shot", file);
    return file;
  }

  /** What the app's code wrote to the phone's log, and crashes. */
  async log(lines = 80) {
    return this.shell(
      `logcat -d -s ReactNativeJS:V ReactNative:W AndroidRuntime:E libc:F DEBUG:F | tail -${lines}`,
    );
  }

  async restartApp() {
    await this.shell(`am force-stop ${APP}`);
    await this.lease.apps.launch(APP);
  }

  /** Ends the lease. Once, however often it is called: also if someone presses Ctrl+C twice. */
  close() {
    this.closing ??= release(this.client, this.lease.id, "phone").then((cost) => {
      if (this.ownsState) forgetState();
      say(JSON.stringify(cost));
      return cost;
    });
    return this.closing;
  }
}

/**
 * A phone with the app of `commit` on it and open. It ends by itself after `minutes`.
 * The app talks to the server of `./rig server-up` if one is up. If not, a server of its own starts on
 * the phone, which takes about ten seconds and is the only way with an account that may hold one lease.
 */
export async function open({ commit, minutes = 15 } = {}) {
  const earlier = readState();
  const remote = earlier?.status === "up" && earlier.where === "ubuntu" ? serverState() : null;
  if (earlier && !remote && Date.parse(earlier.expiresAt) > Date.now()) {
    throw new Error(`A phone may still be up (${earlier.leaseId}). Run: ./rig server-down`);
  }
  // Everything that takes time comes before the lease, which costs from its first minute.
  const { sha, apk } = baseApk(commit ?? remote?.commit ?? "HEAD");
  const files = remote ? null : filesForPhone(sha);
  const address = remote?.address ?? ADDRESS_ON_PHONE;
  const app = new Uint8Array(
    readFileSync(addressed(apk, join(BUILD, "familia.apk"), address, address)),
  );

  const client = await embody();
  const leasing = client.leases
    .create({
      template: "android-emulator",
      ttlSeconds: minutes * 60,
      idleTimeoutSeconds: Math.min(minutes * 60, 600),
      name: "familia-rig-phone",
      deviceLogs: true,
    })
    .then((lease) => new Phone(client, lease));
  // Also while the lease is still being made: it ends as soon as it has an ID.
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(
      signal,
      () =>
        void leasing
          .then((made) => made.close())
          .catch(() => {})
          .finally(() => process.exit(130)),
    );
  const phone = await leasing;
  const { lease } = phone;
  say("leased", lease.id);
  try {
    if (remote) {
      phone.server = await client.leases.get(remote.leaseId);
      phone.account = remote.account;
      await lease.apps.install({ data: app, filename: "familia.apk" });
    } else {
      const state = {
        status: "starting",
        where: "phone",
        leaseId: lease.id,
        commit: sha,
        expiresAt: new Date(Date.now() + minutes * 60_000).toISOString(),
      };
      writeState(state);
      phone.ownsState = true;
      const [{ account }] = await Promise.all([
        startServer(lease, files),
        lease.apps.install({ data: app, filename: "familia.apk" }),
      ]);
      phone.server = lease;
      phone.account = account;
      writeState({ ...state, status: "up", address, account });
    }
    await lease.apps.launch(APP);
    say("the app is open");
    return phone;
  } catch (err) {
    await phone.close();
    throw err;
  }
}

/** Signs in as a person does: types the email, gets the code that the API wrote, types it. */
export async function signIn(phone, { shots = false } = {}) {
  const { server, account } = phone;
  await phone.waitFor("Send code", { seconds: 60 });
  if (shots) await phone.screenshot("01-sign-in");
  await phone.type(account.email, { field: 0 });
  await phone.hideKeyboard();
  const from = await mark(server);
  await phone.tap("Send code");
  const code = await codeAfter(server, from);
  await phone.waitFor(`Code sent to ${account.email}`);
  await phone.type(code, { field: 0 });
  await phone.hideKeyboard();
  if (shots) await phone.screenshot("02-code");
  await phone.tap("Verify");
  await phone.waitFor(`Hello, ${account.firstName}`, { seconds: 30 });
  say("signed in as", account.email);
}
