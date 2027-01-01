// The notifications of the phone itself. Everything of expo-notifications that the app uses is
// here: only what the phone does alone. Nothing asks for a push token, so no server of Google or
// Apple is part of it.

import { t } from "@familia/copy";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { errand } from "../lock/away";

import type { Note, When } from "./planning";

/** The name that Android keeps the settings of these notifications under. */
const CHANNEL = "reminders";

// Without it, nothing is shown while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Where the phone is now, such as "America/New_York". */
export const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

export type Permission = "allowed" | "can_ask" | "refused";

/**
 * Before the first question, an iPhone says "undetermined", but Android 13 "denied" like after a
 * no. On both, `canAskAgain` tells whether asking still does something.
 */
const permissionOf = ({
  status,
  canAskAgain,
}: Pick<Notifications.NotificationPermissionsStatus, "canAskAgain" | "status">): Permission => {
  if (status === "granted") return "allowed";
  return canAskAgain ? "can_ask" : "refused";
};

export async function permission(): Promise<Permission> {
  const forApp = permissionOf(await Notifications.getPermissionsAsync());
  if (forApp !== "allowed" || Platform.OS !== "android") return forApp;
  // There, they can also turn off only these, and the app stays allowed.
  const channel = await Notifications.getNotificationChannelAsync(CHANNEL);
  return channel?.importance === Notifications.AndroidImportance.NONE ? "refused" : "allowed";
}

/** Android 13 and later asks only once there is a channel. Before that, nobody has to be asked. */
const makeChannel = async (): Promise<void> => {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: t("en", "reminders.phone.channel"),
    importance: Notifications.AndroidImportance.DEFAULT,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    showBadge: false,
  });
};

/** Shows the question of the phone, if it still can. */
export async function ask(): Promise<Permission> {
  await makeChannel();
  return permissionOf(
    await errand(() =>
      Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
      }),
    ),
  );
}

const isWhen = (data: unknown): data is When =>
  typeof data === "object" &&
  data !== null &&
  ["at", "local", "zone"].every((key) => typeof Reflect.get(data, key) === "string");

/** What the phone will show, as far as it is still to come. */
export async function planned(): Promise<Note[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.map(({ identifier: id, content: { title, body, data } }) => {
    // One without a time is unknown here, and is replaced.
    const { at, local, zone } = isWhen(data) ? data : { at: "", local: "", zone: "" };
    return { id, title: title ?? "", body: body || null, at, local, zone };
  });
}

/**
 * On an iPhone it goes by the clock on the wall, so it follows the phone to another time zone by
 * itself. Android has only the moment for that: see `follow` in keep.ts for when the app is
 * opened there, and native/ZoneChangedReceiver.kt for when it isn't.
 */
function triggerFor({ at, local }: When): Notifications.SchedulableNotificationTriggerInput {
  if (Platform.OS === "ios") {
    const [year = 0, month = 1, day = 1, hour = 0, minute = 0] = local.split(/[-T:]/).map(Number);
    const type = Notifications.SchedulableTriggerInputTypes.CALENDAR;
    return { type, year, month, day, hour, minute, second: 0, repeats: false };
  }
  const type = Notifications.SchedulableTriggerInputTypes.DATE;
  return { type, date: new Date(at), channelId: CHANNEL };
}

export async function add(notes: readonly Note[], isOver: () => boolean): Promise<void> {
  if (notes.length > 0) await makeChannel();
  for (const note of notes) {
    if (isOver()) return;
    const { id, title, body, at, local, zone } = note;
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title, body, sound: true, data: { at, local, zone } },
      trigger: triggerFor(note),
    });
  }
}

export async function remove(ids: readonly string[]): Promise<void> {
  for (const id of ids) await Notifications.cancelScheduledNotificationAsync(id);
}

/** All of them, also those that are on the lock screen already, and one that was tapped and waits. */
export async function clear(): Promise<void> {
  Notifications.clearLastNotificationResponse();
  await Promise.all([
    Notifications.cancelAllScheduledNotificationsAsync(),
    Notifications.dismissAllNotificationsAsync(),
  ]);
}

/** When they tap one, also if that starts the app. */
export function onOpened(
  fn: (note: { id: string; local: string | null; zone: string | null }) => void,
): () => void {
  const tell = ({ notification }: Notifications.NotificationResponse) => {
    const { identifier: id, content } = notification.request;
    // Or the next start would open it again.
    Notifications.clearLastNotificationResponse();
    const { local, zone } = isWhen(content.data) ? content.data : { local: null, zone: null };
    fn({ id, local, zone });
  };
  const first = Notifications.getLastNotificationResponse();
  if (first) tell(first);
  const listener = Notifications.addNotificationResponseReceivedListener(tell);
  return () => listener.remove();
}
