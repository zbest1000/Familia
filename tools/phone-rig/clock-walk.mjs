// What is behind the phone's clock while Home moves, by night and by day, and how Home counts a record
// whose status nobody stated: ./rig walk clock-walk.mjs [--commit <commit>] [--patch app-fixes.patch]
import { option } from "./lib.mjs";
import { open, signIn } from "./phone.mjs";

const phone = await open({ commit: option("commit"), minutes: 10 });
/** Moves the page up by some pixels, slowly, so that it stays where the finger stops. */
const move = async (pixels) => {
  const { width } = await phone.lease.screen.size();
  await phone.shell(
    `input motionevent DOWN ${width - 60} 1900; for y in 1 2 3 4 5 6 7 8; do input motionevent MOVE ${width - 60} $((1900 - ${pixels} * y / 8)); done; sleep 0.3; input motionevent UP ${width - 60} ${1900 - pixels}`,
  );
};
try {
  await signIn(phone);
  await phone.tap("Add");
  await phone.tap("Allergy");
  await phone.waitFor("What you're allergic to");
  await phone.type("Penicillin", { field: 0 });
  await phone.hideKeyboard();
  await phone.tap("Medicine");
  await phone.tap("Save", { scroll: true });
  await phone.waitFor("Your record is saved.");
  console.log(
    "listening:",
    await phone.shell(
      "cat /proc/net/tcp /proc/net/tcp6 2>/dev/null | grep ' 0A ' | grep -iE ':(0BB8|1538|18EB) ' || echo none",
    ),
  );
  for (const [name, zone, hello] of [
    ["night", "Etc/GMT+4", "Hello,"],
    ["day", "Etc/GMT-8", "Hello,"],
  ]) {
    await phone.shell(`cmd alarm set-timezone ${zone}`);
    await phone.restartApp();
    await phone.waitFor(hello, { seconds: 40 });
    await phone.waitFor("on your list");
    await phone.screenshot(`clock-${name}-0`);
    for (const step of [1, 2, 3]) {
      await move(550);
      await phone.screenshot(`clock-${name}-${step}`);
    }
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await phone.close();
}
