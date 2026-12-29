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
import { AccessibilityInfo, Alert, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { turnedOn } from "../../lib/reminders/keep";
import { zoneHere } from "../../lib/reminders/phone";
import { momentInWords, nameOf, scheduleInWords } from "../../lib/reminders/words";
import { useLocale } from "../../lib/signed-in";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Card, Empty, Heading, Problem, Screen, Text, useLoad, WhenLoaded } from "../../ui";

import { OnOff } from "./OnOff";
import { PhoneLimits, PhoneProblem } from "./ThisPhone";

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
    <Screen intro={t("en", "reminders.phone.intro")}>
      <Text emphasis="secondary">{t("en", "reminders.phone.private")}</Text>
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
      {tapped.local !== null ? (
        <Card style={{ gap: space.s2 }}>
          <Heading>{t("en", "reminders.phone.now")}</Heading>
          {now.map((reminder) => (
            <Text key={reminder.id}>{nameOf(reminder)}</Text>
          ))}
          {now.length === 0 ? <Text>{t("en", "reminders.phone.now.gone")}</Text> : null}
        </Card>
      ) : null}
      {all.reminders.some(({ isOn }) => isOn) ? <PhoneProblem /> : null}

      <Heading>{t("en", "reminders.mine")}</Heading>
      {mine.length === 0 ? <Empty text={t("en", "reminders.none")} /> : null}
      {mine.map((reminder) => (
        <OwnCard key={reminder.id} {...{ reminder, onChanged }} />
      ))}
      <Button label={t("en", "reminders.add")} onPress={() => go.to("NewReminder")} />

      <Heading>{t("en", "reminders.automatic")}</Heading>
      <Text>{t("en", "reminders.automatic.about")}</Text>
      {AutomaticReminderKind.options.map((kind) => (
        <AutomaticCard
          key={kind}
          reminder={all.reminders.find((one) => one.kind === kind)}
          {...{ kind, isHere, onChanged }}
        />
      ))}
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

function OwnCard({
  reminder,
  onChanged,
}: {
  reminder: Reminder;
  onChanged: (all: Reminders) => void;
}) {
  const locale = useLocale();
  const go = useGo();
  const { busy, problem, send } = useChange(onChanged);
  const { id, schedule, isOn, byEmail } = reminder;
  if (!schedule) return null;
  const title = nameOf(reminder);
  const when = scheduleInWords(locale, schedule);
  const name = t("en", "reminders.named", { name: title, schedule: when });

  async function turn(on: boolean) {
    if ((await send(() => api.changeReminder(id, { isOn: on }))) && on) await turnedOn();
  }
  const askToDelete = () =>
    Alert.alert(t("en", "reminders.delete.title"), t("en", "reminders.delete.about"), [
      { text: t("en", "reminders.delete.no"), style: "cancel" },
      {
        text: t("en", "reminders.delete"),
        style: "destructive",
        onPress: () => void send(() => api.deleteReminder(id)),
      },
    ]);

  return (
    <Card style={{ gap: space.s2 }}>
      <Heading level={3}>{title}</Heading>
      <Text>{when}</Text>
      <Next isOn={isOn} next={isOn ? nextOf(schedule) : null} />
      <OnOff
        label={t("en", "reminders.on")}
        name={t("en", "reminders.on.label", { name })}
        {...{ isOn, busy }}
        onChange={(on) => void turn(on)}
      />
      {byEmail ? <Text emphasis="secondary">{t("en", "reminders.phone.byEmail")}</Text> : null}
      <Problem text={problem} />
      <View style={styles.buttons}>
        <Button
          look="second"
          label={t("en", "reminders.change")}
          accessibilityLabel={t("en", "reminders.change.label", { name })}
          disabled={busy}
          onPress={() => go.to("ChangeReminder", { id })}
        />
        <Button
          look="second"
          label={t("en", "reminders.delete")}
          accessibilityLabel={t("en", "reminders.delete.label", { name })}
          disabled={busy}
          onPress={askToDelete}
        />
      </View>
    </Card>
  );
}

/** One that takes its times from the records. `reminder` is undefined before it was ever on. */
function AutomaticCard({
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
  const { busy, problem, send } = useChange(onChanged);
  const { isOn = false, byEmail = false, next = null } = reminder ?? {};
  const name = t("en", `reminders.automatic.${kind}`);

  async function turn(on: boolean) {
    const input = { kind, timeZone: zoneHere(), isOn: on };
    if ((await send(() => api.switchAutomaticReminder(input))) && on) await turnedOn();
  }
  return (
    <Card style={{ gap: space.s2 }}>
      <Heading level={3}>{name}</Heading>
      <Text>{t("en", `reminders.automatic.${kind}.about`)}</Text>
      {isOn && !isHere ? null : <Next isOn={isOn} next={next} />}
      <OnOff
        label={t("en", "reminders.on")}
        name={t("en", "reminders.on.label", { name })}
        {...{ isOn, busy }}
        onChange={(on) => void turn(on)}
      />
      {byEmail ? <Text emphasis="secondary">{t("en", "reminders.phone.byEmail")}</Text> : null}
      <Problem text={problem} />
    </Card>
  );
}

function Next({ isOn, next }: { isOn: boolean; next: ReminderMoment | null }) {
  const locale = useLocale();
  let text = t("en", "reminders.isOff");
  if (isOn) {
    text = next
      ? t("en", "reminders.next", { when: momentInWords(locale, next) })
      : t("en", "reminders.noNext");
  }
  return <Text emphasis="secondary">{text}</Text>;
}

const styles = StyleSheet.create({
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
});
