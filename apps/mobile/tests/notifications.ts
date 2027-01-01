// The notifications of a phone, without one: it keeps what it is told to show, as expo-notifications does.

type Content = { title: string; body: string | null; data: Record<string, unknown> };
export type Scheduled = { identifier: string; content: Content; trigger: Record<string, unknown> };
type Response = { notification: { request: { identifier: string; content: Content } } };
type Answer = { status: "granted" | "denied" | "undetermined"; canAskAgain: boolean };

/** Only here: what the phone has, and what its owner says. A test changes it. */
export const phone = {
  scheduled: new Map<string, Scheduled>(),
  /** Those that are on the lock screen. */
  shown: 0,
  channels: [] as string[],
  /** They turned off only the reminders in the settings of Android. */
  isChannelOff: false,
  may: { status: "undetermined", canAskAgain: true } as Answer,
  /** What they answer when they are asked. */
  says: { status: "granted", canAskAgain: true } as Answer,
  asked: 0,
  /** What each call waits for. */
  slow: async () => {},
  /** What goes on while the phone asks whether it may show any. */
  whileAsked: () => {},
  tapped: null as Response | null,
  hearing: new Set<(response: Response) => void>(),
  reset() {
    phone.scheduled.clear();
    Object.assign(phone, { shown: 0, channels: [], asked: 0, tapped: null, isChannelOff: false });
    phone.may = { status: "undetermined", canAskAgain: true };
    phone.says = { status: "granted", canAskAgain: true };
    phone.slow = async () => {};
    phone.whileAsked = () => {};
    phone.hearing.clear();
  },
  tap(identifier: string, data: Record<string, unknown>) {
    const content = { title: "", body: null, data };
    phone.tapped = { notification: { request: { identifier, content } } };
    for (const heard of [...phone.hearing]) heard(phone.tapped);
  },
};
const answer = () => ({ ...phone.may, granted: phone.may.status === "granted" });

export const AndroidImportance = { NONE: 2, DEFAULT: 5 };
export const AndroidNotificationVisibility = { PRIVATE: 2 };
export const SchedulableTriggerInputTypes = { CALENDAR: "calendar", DATE: "date" };
export const setNotificationHandler = () => {};
export const getPermissionsAsync = async () => answer();
export const requestPermissionsAsync = async () => {
  phone.whileAsked();
  phone.asked++;
  phone.may = phone.says;
  return answer();
};
export const setNotificationChannelAsync = async (name: string) => void phone.channels.push(name);
export const getNotificationChannelAsync = async (name: string) =>
  phone.channels.includes(name) ? { importance: phone.isChannelOff ? 2 : 5 } : null;
export const getAllScheduledNotificationsAsync = async () => [...phone.scheduled.values()];
export const scheduleNotificationAsync = async (one: Scheduled) => {
  await phone.slow();
  phone.scheduled.set(one.identifier, one);
  return one.identifier;
};
export const cancelScheduledNotificationAsync = async (id: string) =>
  void phone.scheduled.delete(id);
export const cancelAllScheduledNotificationsAsync = async () => phone.scheduled.clear();
export const dismissAllNotificationsAsync = async () => void (phone.shown = 0);
export const getLastNotificationResponse = () => phone.tapped;
export const clearLastNotificationResponse = () => void (phone.tapped = null);
export const addNotificationResponseReceivedListener = (fn: (response: Response) => void) => {
  phone.hearing.add(fn);
  return { remove: () => void phone.hearing.delete(fn) };
};
