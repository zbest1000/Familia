// ./rig server-up [--commit <commit>] [--minutes 30]: a throwaway API on a leased Ubuntu machine.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { apiBundle, toolsBundle } from "./api-bundle.mjs";
import {
  RIG,
  embody,
  forgetState,
  madeUpPerson,
  on,
  option,
  readState,
  release,
  say,
  send,
  writeState,
} from "./lib.mjs";

const earlier = readState();
if (earlier && Date.parse(earlier.expiresAt) > Date.now()) {
  throw new Error(`A server may still be up (${earlier.leaseId}). Run: ./rig server-down`);
}
const minutes = Number(option("minutes", "30"));
if (!(minutes >= 5 && minutes <= 30)) throw new Error("--minutes must be from 5 to 30");

// Before leasing: it takes minutes the first time, and a lease costs from the first one.
const { sha, file: api } = apiBundle(option("commit", "HEAD"));
const tools = toolsBundle();

const client = await embody();
// It ends by itself after this long, whatever happens to this script or this machine.
const seconds = minutes * 60;
const leasing = client.leases.create({
  template: "ubuntu",
  ttlSeconds: seconds,
  idleTimeoutSeconds: seconds,
  name: "familia-rig-server",
});
let ending;
const giveUp = () =>
  (ending ??= leasing
    .then(({ id }) => release(client, id, "server"))
    .then((cost) => {
      say(JSON.stringify(cost));
      forgetState();
    }));
// Also while the lease is still being made: it ends as soon as it has an ID.
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(
    signal,
    () =>
      void giveUp()
        .catch(() => {})
        .finally(() => process.exit(130)),
  );
const lease = await leasing;
const state = {
  status: "starting",
  where: "ubuntu",
  leaseId: lease.id,
  commit: sha,
  expiresAt: lease.expiresAt?.toISOString() ?? new Date(Date.now() + seconds * 1000).toISOString(),
};
writeState(state);
say("leased", lease.id, "until", state.expiresAt);

try {
  const home = (await on(lease, "mkdir -p ~/up ~/rig && chmod 700 ~/rig && cd && pwd")).trim();
  const unpack = (folder) => (file) =>
    `mkdir -p ~/rig/${folder} && xz -dc -T0 ${file} | tar -xf - -C ~/rig/${folder}`;
  await send(lease, tools, `${home}/up`, unpack("tools"));
  await send(lease, api, `${home}/up`, unpack("api"));
  for (const name of ["start.sh", "tunnel.sh", "account.mjs", "loopback.cjs"]) {
    await lease.fs.write(`${home}/rig/${name}`, readFileSync(join(RIG, "on-lease", name), "utf8"));
  }
  say((await on(lease, "bash ~/rig/start.sh", 240)).trim().replaceAll("\n", " | "));
  const address = (
    await on(
      lease,
      "bash ~/rig/tunnel.sh 2> ~/rig/log/tunnel-start.log || { cat ~/rig/log/tunnel-start.log; exit 1; }",
      300,
    )
  ).trim();
  say("public address", address);
  const account = madeUpPerson();
  say(
    (
      await on(
        lease,
        `~/rig/tools/bin/node ~/rig/account.mjs ${account.email} ${account.firstName} ${account.lastName}`,
      )
    ).trim(),
  );
  writeState({ ...state, status: "up", address, account });
  say("up. state.json has the address and the test account");
} catch (err) {
  console.error(err.message, err.nextStep ?? "");
  await giveUp();
  process.exit(1);
}
