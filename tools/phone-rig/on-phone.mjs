// Runs the test server on the leased phone itself, next to the app. This account may hold one lease at a
// time, so a server on a machine of its own and a phone can't be up together.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { apiBundle, phoneToolsBundle } from "./api-bundle.mjs";
import { RIG, madeUpPerson, on, say, send } from "./lib.mjs";

const THERE = "/data/local/tmp/rig";
/**
 * This phone, by its other name. The app takes "localhost" and 127.0.0.1 for the developer's computer
 * (src/lib/address.ts), and all of 127.x.x.x is the phone itself.
 */
export const ADDRESS_ON_PHONE = "http://127.0.0.2:3000";

/** The files to send. Make them before leasing: it takes a minute or two the first time. */
export const filesForPhone = (commit) => {
  const api = apiBundle(commit);
  return { ...api, tools: phoneToolsBundle() };
};

export async function startServer(lease, { tools, phoneFile }) {
  const unpack = (folder) => (file) =>
    `mkdir -p ${THERE}/${folder} && tar -xzf ${file} -C ${THERE}/${folder}`;
  await Promise.all([
    send(lease, tools, `${THERE}/up`, unpack("tools")),
    send(lease, phoneFile, `${THERE}/up`, unpack("api")),
  ]);
  for (const name of ["start-android.sh", "account.mjs", "loopback.cjs"]) {
    await lease.fs.write(`${THERE}/${name}`, readFileSync(join(RIG, "on-lease", name), "utf8"));
  }
  say((await on(lease, `sh ${THERE}/start-android.sh 2>&1`, 300)).trim().replaceAll("\n", " | "));
  const account = madeUpPerson();
  say(
    (
      await on(
        lease,
        `RIG_API=${ADDRESS_ON_PHONE} ${THERE}/tools/bin/node ${THERE}/account.mjs ${account.email} ${account.firstName} ${account.lastName}`,
      )
    ).trim(),
  );
  return { address: ADDRESS_ON_PHONE, account };
}
