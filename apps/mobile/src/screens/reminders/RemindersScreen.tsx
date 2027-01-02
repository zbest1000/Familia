import { t, type CopyKey } from "@familia/copy";
import {
  AutomaticReminderKind,
  dayOfDose,
  momentOf,
  momentsBetween,
  type Reminder,
  type ReminderMoment,
  type Reminders,
  type ReminderSchedule,
  remindersOnDay,
  REMINDER_LOOK_AHEAD_DAYS,
} from "@familia/domain";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { notice } from "../../lib/notice";
import { turnedOn } from "../../lib/reminders/keep";
import { zoneHere } from "../../lib/reminders/phone";
import { nameOf, nextInWords, scheduleInWords, timeAndDays } from "../../lib/reminders/words";
import { useLocale } from "../../lib/signed-in";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Add,
  Button,
  Card,
  Empty,
  Heading,
  Note,
  Part,
  Problem,
  Row,
  Rows,
  Screen,
  Switch,
  Text,
  useDayInWords,
  useLoad,
  WhenLoaded,
} from "../../ui";

import {
  PhoneLimits,
  PhoneProblem,
  useReminderSwitch,
  useThisPhone,
  whyNotShown,
  type ThisPhone,
} from "./ThisPhone";
import { TimeRow } from "./TimeRow";

import type { ScreenProps } from "../../features/types";

/** When the notification came that they tapped, by the clock there, and where that was. */
type Tapped = { local: string | null; zone: string | null };

/** What the person wants to be reminded of, and when. This phone shows it. */
export function RemindersScreen({ route }: ScreenProps<Partial<Tapped>>) {
  /** As the last change left it. It is newer than what was loaded before. */
  const [changed, setChanged] = useState<Reminders | null>(null);
  const loaded = useLoad(
    async () => {
      const all = await api.getReminders(zoneHere());
      setChanged(null);
      return all;
    },
    t("en", "reminders.loadFailed"),
  );
  const go = useGo();
  return (
    <Screen
      parts
      intro={t("en", "phone.care.reminders.intro")}
      // Always in sight, also if the reminders can't be loaded, and next to its reason.
      mustKnow={t("en", "phone.care.dontRely")}
      refresh={loaded.refresh}
      action={
        <Add
          label={t("en", "phone.ui.add")}
          name={t("en", "reminders.add")}
          onPress={() => go.to("NewReminder")}
        />
      }
    >
      <WhenLoaded of={loaded}>
        {(data) => (
          <Lists
            all={changed ?? data}
            tapped={{ local: null, zone: null, ...route.params }}
            onChanged={setChanged}
          />
        )}
      </WhenLoaded>
    </Screen>
  );
}

const DAY = 86_400_000;

/** By the clock of this phone. The API may go by that of another place, for the emails. */
function nextOf(schedule: ReminderSchedule): ReminderMoment | null {
  const after = new Date();
  const upTo = new Date(after.getTime() + REMINDER_LOOK_AHEAD_DAYS * DAY);
  const onDay = (day: string) => remindersOnDay(schedule, day);
  return momentsBetween(onDay, { timeZone: zoneHere(), after, upTo })[0] ?? null;
}

/** As it was planned: a time that the clocks skipped came later. */
function cameAt(schedule: ReminderSchedule, { local, zone }: Tapped): boolean {
  if (local === null) return false;
  return remindersOnDay(schedule, dayOfDose(local)).some(
    (time) => momentOf(time, zone ?? zoneHere()).local === local,
  );
}

function Lists({
  all,
  tapped,
  onChanged,
}: {
  all: Reminders;
  tapped: Tapped;
  onChanged: (all: Reminders) => void;
}) {
  const phone = useThisPhone();
  const mine = all.reminders.filter(({ schedule }) => schedule !== null);
  const now = mine.filter(
    ({ kind, schedule }) => kind === "own" && schedule !== null && cameAt(schedule, tapped),
  );
  const isHere = all.timeZone === zoneHere();
  return (
    <>
      {all.reminders.some(({ isOn }) => isOn) ? <PhoneProblem phone={phone} /> : null}
      {isHere ? null : <OtherZone zone={all.timeZone} onChanged={onChanged} />}
      {tapped.local !== null ? (
        <Card style={styles.card}>
          <Heading>{t("en", "reminders.phone.now")}</Heading>
          {now.map((reminder) => (
            <Text key={reminder.id} variant="value">
              {nameOf(reminder)}
            </Text>
          ))}
          {now.length === 0 ? <Text>{t("en", "reminders.phone.now.gone")}</Text> : null}
        </Card>
      ) : null}
      <Part title={t("en", "reminders.mine")}>
        {mine.length === 0 ? (
          <Empty text={t("en", "reminders.none")} />
        ) : (
          <Rows>
            {mine.map((reminder) => (
              <OwnRow key={reminder.id} {...{ reminder, phone, onChanged }} />
            ))}
          </Rows>
        )}
      </Part>
      <Part title={t("en", "reminders.automatic")}>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "reminders.automatic.about")}
        </Text>
        <Rows>
          {AutomaticReminderKind.options.map((kind) => (
            <AutomaticRow
              key={kind}
              reminder={all.reminders.find((one) => one.kind === kind)}
              {...{ kind, isHere, phone, onChanged }}
            />
          ))}
        </Rows>
      </Part>
      <PhoneLimits />
    </>
  );
}

/** `isUnsure`: nobody knows whether it was changed, so it is not shown as a mistake. */
type Why = { text: string; isUnsure: boolean } | null;

/** Sends one change and says why if that failed. */
function useChange(onChanged: (all: Reminders) => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Why>(null);
  async function send(request: () => Promise<Reminders>): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setProblem(null);
    try {
      onChanged(await request());
      return true;
    } catch (err) {
      const says = { failed: t("en", "reminders.failed"), unsure: t("en", "reminders.unsure") };
      const why = isNotFound(err) ? t("en", "reminders.gone") : whyNotSurelySaved(err, says);
      setProblem({ text: why, isUnsure: mayHaveWorked(err) });
      // A screen reader doesn't notice it by itself.
      AccessibilityInfo.announceForAccessibility(why);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, send };
}

/** This phone goes by its own clock, and the emails by that of the place that is saved. */
function OtherZone({ zone, onChanged }: { zone: string; onChanged: (all: Reminders) => void }) {
  const here = zoneHere();
  const { busy, problem, send } = useChange(onChanged);
  return (
    <View style={styles.zone}>
      <Note>
        <Text>
          {`${t("en", "phone.care.zone", { zone })} ${t("en", "reminders.zone.other", { zone: here })}`}
        </Text>
      </Note>
      <Button
        compact
        look="second"
        label={t("en", "reminders.zone.change")}
        busy={busy}
        onPress={async () => {
          if (await send(() => api.changeReminderSettings({ timeZone: here }))) {
            notice.show(t("en", "reminders.zone.changed"));
          }
        }}
      />
      {problem ? <Problem {...problem} /> : null}
    </View>
  );
}

/** One that they made. It leads to its form, and the switch beside it turns it on and off. */
function OwnRow({
  reminder,
  phone,
  onChanged,
}: {
  reminder: Reminder;
  phone: ThisPhone;
  onChanged: (all: Reminders) => void;
}) {
  const locale = useLocale();
  const go = useGo();
  const nextOne = useNext(phone);
  const { busy, problem, send } = useChange(onChanged);
  const { id, schedule, isOn, byEmail } = reminder;
  const shown = useReminderSwitch({
    ...{ phone, isOn, byEmail },
    turn: async (on) => {
      if ((await send(() => api.changeReminder(id, { isOn: on }))) && on) await turnedOn();
    },
  });
  if (!schedule) return null;
  const title = nameOf(reminder);
  const { time, days } = timeAndDays(locale, schedule);
  const notes = [
    ...(isOn ? nextOne(nextOf(schedule)) : []),
    ...(byEmail ? [t("en", "reminders.phone.byEmail")] : []),
  ];
  // Several can be alike but for their times.
  const name = t("en", "reminders.named", {
    name: title,
    schedule: scheduleInWords(locale, schedule),
  });
  return (
    <>
      <TimeRow
        {...{ title, time, days, notes }}
        label={[
          t("en", "reminders.change.label", { name }),
          ...(isOn ? [] : [t("en", "reminders.isOff")]),
          ...notes,
        ].join(", ")}
        onPress={() => go.to("ChangeReminder", { id })}
        beside={<Switch hidesLabel label={name} {...{ busy }} {...shown.asSwitch} />}
      />
      <WhyNot why={problem} />
      {shown.sheet}
    </>
  );
}

const ABOUT = {
  dose: "phone.care.automatic.dose",
  checkup: "phone.care.automatic.checkup",
  visit: "phone.care.automatic.visit",
} as const satisfies Record<AutomaticReminderKind, CopyKey>;

/** One that takes its times from the records. `reminder` is undefined before it was ever on. */
function AutomaticRow({
  kind,
  reminder,
  isHere,
  phone,
  onChanged,
}: {
  kind: AutomaticReminderKind;
  reminder: Reminder | undefined;
  /** Whether the API goes by the clock of this phone, so that `next` is right here too. */
  isHere: boolean;
  phone: ThisPhone;
  onChanged: (all: Reminders) => void;
}) {
  const nextOne = useNext(phone);
  const { busy, problem, send } = useChange(onChanged);
  const { isOn = false, byEmail = false, next = null } = reminder ?? {};
  const name = t("en", `reminders.automatic.${kind}`);
  const shown = useReminderSwitch({
    ...{ phone, isOn, byEmail },
    turn: async (on) => {
      const input = { kind, timeZone: zoneHere(), isOn: on };
      if ((await send(() => api.switchAutomaticReminder(input))) && on) await turnedOn();
    },
  });
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const about = t("en", ABOUT[kind]);
  const notes = [about, ...(isOn ? nextOne(next, isHere) : [])];
  return (
    <>
      <Row
        title={name}
        note={notes}
        // The switch beside it shows that it is off.
        {...(!isOn && {
          accessibilityLabel: [name, ...notes, t("en", "reminders.isOff")].join(", "),
        })}
        beside={<Switch hidesLabel label={name} {...{ busy }} {...shown.asSwitch} />}
      />
      {/* One that is off comes no way at all. But an email that is on can always be turned off. */}
      {isOn || byEmail ? (
        <View style={styles.email}>
          <Switch
            label={t("en", "reminders.email")}
            accessibilityLabel={t("en", "reminders.email.label", { name })}
            isOn={byEmail}
            busy={busy}
            onChange={(on) =>
              void send(() =>
                api.switchAutomaticReminder({ kind, timeZone: zoneHere(), byEmail: on }),
              )
            }
          />
        </View>
      ) : null}
      <WhyNot why={problem} />
      {shown.sheet}
    </>
  );
}

/** Why it couldn't be changed, below its row. */
const WhyNot = ({ why }: { why: Why }) =>
  why ? (
    <View style={styles.problem}>
      <Problem {...why} />
    </View>
  ) : null;

/**
 * When one that is on comes next, or why this phone may not show it: a time would be a promise.
 * `isKnown` is false if the time is by another clock.
 */
function useNext(phone: ThisPhone) {
  const locale = useLocale();
  const dayInWords = useDayInWords();
  return (next: ReminderMoment | null, isKnown = true): string[] => {
    const whyNot = whyNotShown(phone.shows);
    if (whyNot) return [whyNot];
    if (phone.shows === null || !isKnown) return [];
    return [next ? nextInWords(locale, dayInWords, next) : t("en", "reminders.noNext")];
  };
}

const styles = StyleSheet.create({
  card: { gap: space.s2 },
  zone: { gap: space.s3 },
  email: { paddingHorizontal: space.s4, paddingBottom: space.s2 },
  problem: { paddingHorizontal: space.s4, paddingBottom: space.s3 },
});
