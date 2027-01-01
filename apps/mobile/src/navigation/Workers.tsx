import { KeepGlance } from "../lib/glance/KeepGlance";
import { KeepOutbox } from "../lib/glance/KeepOutbox";
import { KeepsCardCopy } from "../lib/me/follow-card";
import { PlansReminders } from "../lib/reminders/KeepReminders";

/**
 * What goes on for someone whose account is ready, also while the app is locked: widgets, the watch,
 * Siri and the reminders have switches of their own. None of them shows anything or opens a page.
 */
export function Workers() {
  return (
    <>
      <KeepsCardCopy />
      <KeepGlance />
      <KeepOutbox />
      <PlansReminders />
    </>
  );
}
