import { t } from "@familia/copy";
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
import { isNotFound } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { turnedOn } from "../../lib/reminders/keep";
import { zoneHere } from "../../lib/reminders/phone";
import { nameOf, nextInWords, scheduleInWords, timeAndDays } from "../../lib/reminders/words";
import { useLocale } from "../../lib/signed-in";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Add,
  Card,
  Empty,
  Heading,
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

import { PhoneLimits, PhoneProblem } from "./ThisPhone";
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
  return (
    <Screen parts intro={t("en", "phone.care.reminders.intro")} refresh={loaded.refresh}>
      <View style={styles.card}>
        {/* Always in sight, also if the reminders can't be loaded. */}
        <Text strong>{t("en", "phone.care.dontRely")}</Text>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "reminders.phone.private")}
        </Text>
      </View>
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
  const go = useGo();
  const mine = all.reminders.filter(({ schedule }) => schedule !== null);
  const now = mine.filter(
    ({ kind, schedule }) => kind === "own" && schedule !== null && cameAt(schedule, tapped),
  );
  const isHere = all.timeZone === zoneHere();
  return (
    <>
      {all.reminders.some(({ isOn }) => isOn) ? <PhoneProblem /> : null}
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
      <Part
        title={t("en", "reminders.mine")}
        action={
          <Add
            label={t("en", "phone.ui.add")}
            name={t("en", "reminders.add")}
            onPress={() => go.to("NewReminder")}
          />
        }
      >
        {mine.length === 0 ? (
          <Empty text={t("en", "reminders.none")} />
        ) : (
          <Rows>
            {mine.map((reminder) => (
              <OwnRow key={reminder.id} {...{ reminder, onChanged }} />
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
              {...{ kind, isHere, onChanged }}
            />
          ))}
        </Rows>
      </Part>
      <PhoneLimits />
    </>
  );
}

/** Sends one change and says why if that failed. */
function useChange(onChanged: (all: Reminders) => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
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
      setProblem(why);
      // A screen reader doesn't notice it by itself.
      AccessibilityInfo.announceForAccessibility(why);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, send };
}

/** One that they made. It leads to its form, and the switch beside it turns it on and off. */
function OwnRow({
  reminder,
  onChanged,
}: {
  reminder: Reminder;
  onChanged: (all: Reminders) => void;
}) {
  const locale = useLocale();
  const go = useGo();
  const nextOne = useNext();
  const { busy, problem, send } = useChange(onChanged);
  const { id, schedule, isOn, byEmail } = reminder;
  if (!schedule) return null;
  const title = nameOf(reminder);
  const { time, days } = timeAndDays(locale, schedule);
  const next = nextOne(isOn, isOn ? nextOf(schedule) : null);
  const email = byEmail ? [t("en", "reminders.phone.byEmail")] : [];
  // Several can be alike but for their times.
  const name = t("en", "reminders.named", {
    name: title,
    schedule: scheduleInWords(locale, schedule),
  });

  async function turn(on: boolean) {
    if ((await send(() => api.changeReminder(id, { isOn: on }))) && on) await turnedOn();
  }
  return (
    <>
      <TimeRow
        title={title}
        time={time}
        notes={[days, next, ...email]}
        label={[t("en", "reminders.change.label", { name }), next, ...email].join(", ")}
        onPress={() => go.to("ChangeReminder", { id })}
        beside={
          <Switch hidesLabel label={name} {...{ isOn, busy }} onChange={(on) => void turn(on)} />
        }
      />
      <WhyNot text={problem} />
    </>
  );
}

/** One that takes its times from the records. `reminder` is undefined before it was ever on. */
function AutomaticRow({
  kind,
  reminder,
  isHere,
  onChanged,
}: {
  kind: AutomaticReminderKind;
  reminder: Reminder | undefined;
  /** Whether the API goes by the clock of this phone, so that `next` is right here too. */
  isHere: boolean;
  onChanged: (all: Reminders) => void;
}) {
  const nextOne = useNext();
  const { busy, problem, send } = useChange(onChanged);
  const { isOn = false, byEmail = false, next = null } = reminder ?? {};
  const name = t("en", `reminders.automatic.${kind}`);

  async function turn(on: boolean) {
    const input = { kind, timeZone: zoneHere(), isOn: on };
    if ((await send(() => api.switchAutomaticReminder(input))) && on) await turnedOn();
  }
  return (
    <>
      <Row
        title={name}
        note={[
          t("en", `reminders.automatic.${kind}.about`),
          ...(isOn && !isHere ? [] : [nextOne(isOn, next)]),
          ...(byEmail ? [t("en", "reminders.phone.byEmail")] : []),
        ]}
        beside={
          <Switch hidesLabel label={name} {...{ isOn, busy }} onChange={(on) => void turn(on)} />
        }
      />
      <WhyNot text={problem} />
    </>
  );
}

/** Why it couldn't be changed, below its row. */
const WhyNot = ({ text }: { text: string | null }) =>
  text ? (
    <View style={styles.problem}>
      <Problem text={text} />
    </View>
  ) : null;

/** When one comes next, or that it is off. */
function useNext() {
  const locale = useLocale();
  const dayInWords = useDayInWords();
  return (isOn: boolean, next: ReminderMoment | null): string => {
    if (!isOn) return t("en", "reminders.isOff");
    return next ? nextInWords(locale, dayInWords, next) : t("en", "reminders.noNext");
  };
}

const styles = StyleSheet.create({
  card: { gap: space.s2 },
  problem: { paddingHorizontal: space.s4, paddingBottom: space.s3 },
});
