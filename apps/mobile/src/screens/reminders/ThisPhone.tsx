import { t } from "@familia/copy";
import { MOST_ONCE_PLAN_DAYS, MOST_PLAN_DAYS, MOST_PLANNED } from "@familia/domain";
import { space } from "@familia/tokens";
import { useState, useSyncExternalStore } from "react";
import { Linking, Platform } from "react-native";

import { keptNow, onKept, refresh } from "../../lib/reminders/keep";
import { ask, permission } from "../../lib/reminders/phone";
import { Button, Card, Fold, Heading, Problem, Text, useLoad } from "../../ui";

/** What stands between the reminders and this phone. Nothing if all is well. */
export function PhoneProblem() {
  const kept = useSyncExternalStore(onKept, keptNow);
  // Loads again when they come back from the settings of the phone.
  const allowed = useLoad(permission);
  const [isShut, setShut] = useState(false);

  async function allow() {
    await ask().catch(() => null);
    await Promise.all([refresh(), allowed.reload()]);
  }
  async function openSettings() {
    setShut(false);
    try {
      await Linking.openSettings();
    } catch {
      setShut(true);
    }
  }

  // They may have answered the phone since that was loaded.
  if (kept !== "set" && allowed.data !== null && allowed.data !== "allowed") {
    const isRefused = allowed.data === "refused";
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
  if (kept !== "failed") return null;
  return (
    <Card style={{ gap: space.s3 }}>
      <Problem text={t("en", "reminders.phone.failed")} />
      <Button look="second" label={t("en", "page.tryAgain")} onPress={() => void refresh()} />
    </Card>
  );
}

/** What this phone can't do, so that nobody waits for a reminder in vain. */
export function PhoneLimits() {
  return (
    <Fold title={t("en", "reminders.phone.keeps.title")}>
      <Text>
        {t("en", "reminders.phone.keeps", {
          most: MOST_PLANNED,
          days: MOST_PLAN_DAYS,
          onceDays: MOST_ONCE_PLAN_DAYS,
        })}
      </Text>
      {/* An iPhone goes by its own clock without the app. */}
      {Platform.OS === "android" ? <Text>{t("en", "reminders.phone.keeps.zone")}</Text> : null}
      <Text>{t("en", "reminders.phone.keeps.signOut")}</Text>
    </Fold>
  );
}
