// An example of a script that walks the app: it adds an allergy and goes back. Start it with
//   ./rig walk example-walk.mjs [--commit <commit>]
import { option } from "./lib.mjs";
import { open, signIn } from "./phone.mjs";

const phone = await open({ commit: option("commit"), minutes: 10 });
try {
  await signIn(phone);
  await phone.tap("Add");
  await phone.tap("Allergy");
  await phone.waitFor("What you're allergic to");
  await phone.screenshot("walk-1-allergy-form");
  await phone.type("Penicillin", { field: 0 });
  await phone.hideKeyboard();
  await phone.tap("Medicine");
  await phone.screenshot("walk-2-typed");
  await phone.tap("Save", { scroll: true });
  await phone.waitFor("Your record is saved.");
  await phone.tap("Look at it");
  await phone.waitFor("Penicillin");
  await phone.screenshot("walk-3-saved");
  await phone.back();
  await phone.back();
  await phone.waitFor("What do you want to add?");
  await phone.screenshot("walk-4-back");
  await phone.tap("Home");
  await phone.scroll("down");
  await phone.screenshot("walk-5-home-scrolled");
  await phone.tap("Me");
  await phone.scroll("down");
  await phone.scroll("down");
  await phone.screenshot("walk-6-me-bottom");
  console.log(await phone.log(20));
} finally {
  await phone.close();
}
