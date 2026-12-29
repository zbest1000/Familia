import { ReminderFormScreen } from "../screens/reminders/ReminderFormScreen";
import { RemindersScreen } from "../screens/reminders/RemindersScreen";

import type { Feature } from "./types";

export const reminders: Feature = {
  key: "reminders",
  place: "me",
  title: "reminders.title",
  about: "reminders.about",
  route: "Reminders",
  screen: RemindersScreen,
  more: [
    { route: "NewReminder", title: "reminders.form.new", screen: ReminderFormScreen },
    { route: "ChangeReminder", title: "reminders.form.change", screen: ReminderFormScreen },
  ],
};
