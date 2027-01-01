import { t } from "@familia/copy";
import { MOST_ONCE_PLAN_DAYS, MOST_PLAN_DAYS, MOST_PLANNED } from "@familia/domain";
import { space } from "@familia/tokens";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Linking, Platform } from "react-native";

import { keptNow, onKept, refresh } from "../../lib/reminders/keep";
import { ask, permission } from "../../lib/reminders/phone";
import { Button, Card, Fold, Heading, Problem, Sheet, Text, useLoad } from "../../ui";

/**
 * Whether this phone shows a reminder that is on. `no`: it may not show any. `maybe`: it may, but
 * it couldn't get the newest plan. `unknown`: it doesn't say. Null while it is asked.
 */
export type Shows = "yes" | "no" | "maybe" | "unknown" | null;

export type ThisPhone = {
  shows: Shows;
  /** The phone doesn't ask any more, so only its settings help. */
  isRefused: boolean;
  /** The settings couldn't be opened. */
  isShut: boolean;
  /** Shows the question of the phone. */
  allow: () => Promise<void>;
  openSettings: () => Promise<void>;
};

/** One for the whole page, so that no row says something else than the card above them. */
export function useThisPhone(): ThisPhone {
  const kept = useSyncExternalStore(onKept, keptNow);
  // Loads again when they come back from the settings of the phone.
  const { data, failed, refresh: look } = useLoad(permission);
  // And when they answered the phone, after a switch or anywhere else.
  useEffect(() => onKept(() => void look()), [look]);
  const [isShut, setShut] = useState(false);

  async function allow() {
    await ask().catch(() => null);
    await Promise.all([refresh(), look()]);
  }
  async function openSettings() {
    setShut(false);
    try {
      await Linking.openSettings();
    } catch {
      setShut(true);
    }
  }
  const may = data === null ? (failed === null ? null : "unknown") : data === "allowed";
  const shows = may === true ? (kept === "failed" ? "maybe" : "yes") : may === false ? "no" : may;
  return { shows, isRefused: data === "refused", isShut, allow, openSettings };
}

/** What to say of one that is on, in place of when it comes next. Null if this phone shows it. */
export function whyNotShown(shows: Shows): string | null {
  if (shows === "no") return t("en", "phone.care.notShown");
  if (shows === "maybe") return t("en", "phone.care.notShown.maybe");
  return shows === "unknown" ? t("en", "phone.care.notShown.unknown") : null;
}

/** What stands between the reminders and this phone. Nothing if all is well. */
export function PhoneProblem({ phone }: { phone: ThisPhone }) {
  const { shows, isRefused, isShut, allow, openSettings } = phone;
  if (shows === "no") {
    return (
      <Card style={{ gap: space.s3 }}>
        <Heading>{t("en", "reminders.phone.off.title")}</Heading>
        <Text>
          {t("en", isRefused ? "reminders.phone.off.settings" : "reminders.phone.off.ask")}
        </Text>
        {isRefused ? (
          <>
            <Problem text={isShut ? t("en", "reminders.phone.off.notOpened") : null} />
            <Button
              label={t("en", "reminders.phone.off.open")}
              onPress={() => void openSettings()}
            />
          </>
        ) : (
          <Button label={t("en", "reminders.phone.off.allow")} onPress={() => void allow()} />
        )}
      </Card>
    );
  }
  if (shows !== "maybe") return null;
  return (
    <Card style={{ gap: space.s3 }}>
      <Problem isUnsure text={t("en", "reminders.phone.failed")} />
      <Button look="second" label={t("en", "page.tryAgain")} onPress={() => void refresh()} />
    </Card>
  );
}

/**
 * The switch of a reminder. It is only on if the reminder comes: on this phone, or by email. One
 * that they turned on, but that this phone may not show, is drawn off. A press then asks the phone,
 * and if that doesn't ask any more, a sheet has the way to its settings, and the way to turn the
 * reminder off for good.
 */
export function useReminderSwitch({
  phone,
  isOn,
  byEmail,
  turn,
}: {
  phone: ThisPhone;
  /** What they chose, which counts for all of their phones. */
  isOn: boolean;
  byEmail: boolean;
  turn: (on: boolean) => Promise<void>;
}) {
  const [isAsking, setAsking] = useState(false);
  const { shows, isRefused, allow, openSettings } = phone;
  const isWaiting = isOn && !byEmail && shows === "no";
  const now = useRef(isWaiting);
  now.current = isWaiting;

  async function onChange(on: boolean) {
    if (isWaiting) return isRefused ? setAsking(true) : void allow();
    await turn(on);
    if (!on || (await permission().catch(() => null)) === "allowed" || !now.current) return;
    // The row says why it stays off, but nobody reads that aloud.
    AccessibilityInfo.announceForAccessibility(t("en", "phone.care.notShown"));
  }
  const close = () => setAsking(false);
  const sheet = (
    <Sheet
      isOpen={isAsking}
      title={t("en", "phone.care.notShown.sheet")}
      onClose={close}
      foot={
        <>
          <Button
            label={t("en", "reminders.phone.off.open")}
            onPress={() => {
              close();
              void openSettings();
            }}
          />
          <Button
            look="second"
            label={t("en", "phone.care.turnOff")}
            onPress={() => {
              close();
              void turn(false);
            }}
          />
          <Button look="second" label={t("en", "action.notNow")} onPress={close} />
        </>
      }
    >
      <Text>{t("en", "reminders.phone.off.settings")}</Text>
    </Sheet>
  );
  return {
    asSwitch: { isOn: isOn && !isWaiting, onChange: (on: boolean) => void onChange(on) },
    sheet,
  };
}

/** What this phone can't do, so that nobody waits for a reminder in vain. */
export function PhoneLimits() {
  return (
    <Fold title={t("en", "reminders.phone.keeps.title")}>
      <Text>{t("en", "phone.care.keeps.offline")}</Text>
      <Text>{t("en", "reminders.phone.private")}</Text>
      <Text>{t("en", "phone.care.keeps.checkups")}</Text>
      <Text>
        {t("en", "reminders.phone.keeps", {
          most: MOST_PLANNED,
          days: MOST_PLAN_DAYS,
          onceDays: MOST_ONCE_PLAN_DAYS,
        })}
      </Text>
      {/* An iPhone goes by its own clock without the app, and may bring them from a backup. */}
      {Platform.OS === "android" ? (
        <>
          <Text>{t("en", "reminders.phone.keeps.zone")}</Text>
          <Text>{t("en", "reminders.phone.keeps.newPhone")}</Text>
        </>
      ) : null}
      <Text>{t("en", "reminders.phone.keeps.signOut")}</Text>
    </Fold>
  );
}
