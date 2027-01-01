// ./rig phone-run [--commit <commit>] [--minutes 15]: signs in on a leased phone and takes the first screens.
import { open, signIn } from "./phone.mjs";
import { option, say } from "./lib.mjs";

const phone = await open({ commit: option("commit"), minutes: Number(option("minutes", "15")) });
try {
  await signIn(phone, { shots: true });
  await phone.screenshot("03-home");
  for (const [n, place] of [
    ["04", "Records"],
    ["05", "Add"],
    ["06", "Family"],
    ["07", "Me"],
  ]) {
    await phone.tap(place);
    await phone.lease.ui.wait({ gone: "Loading", timeout_ms: 8000 });
    await phone.screenshot(`${n}-${place.toLowerCase()}`);
  }
  say("done");
} catch (err) {
  console.error(err.message);
  console.error(await phone.log().catch(() => ""));
  process.exitCode = 1;
} finally {
  await phone.close();
}
