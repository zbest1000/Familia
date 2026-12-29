// ./rig server-down: ends every lease of the rig, the phone's too. Safe to repeat.
import { embody, forgetState, readState, release, say } from "./lib.mjs";

const client = await embody();
const state = readState();
if (state) say(JSON.stringify(await release(client, state.leaseId, "server")));
// Also one whose state was lost. Only the rig's own, by name.
const { leases } = await client.leases.list();
for (const { id, view } of leases) {
  if (!view.name?.startsWith("familia-rig-") || id === state?.leaseId) continue;
  if (!["queued", "provisioning", "ready", "recovering"].includes(view.state)) continue;
  say(JSON.stringify(await release(client, id, view.name)));
}
forgetState();
say("nothing of the rig is left");
