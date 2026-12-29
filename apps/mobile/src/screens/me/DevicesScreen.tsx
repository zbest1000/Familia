import { t } from "@familia/copy";
import { Card, Text } from "@familia/ui-mobile";
import { View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { useLoad } from "../../lib/use-load";
import { openWebsite } from "../../lib/website";
import { Button, Screen, WhenLoaded } from "../../ui";

import { styles } from "./parts";

import type { SessionSummary } from "@familia/sdk";

export function deviceLabel({ kind, browser, system }: SessionSummary): string {
  const what = kind === "app" ? t("en", "sessions.app") : (browser ?? t("en", "sessions.browser"));
  return system ? t("en", "sessions.deviceOn", { what, system }) : what;
}

/** Where they are signed in. Only to look at: the website signs out another device. */
export function DevicesScreen() {
  // Two devices of the same kind can have signed in within a minute.
  const { second } = useDates();
  const loaded = useLoad(() => api.listSessions(), t("en", "sessions.loadFailed"));
  return (
    <Screen intro={t("en", "sessions.intro")}>
      <WhenLoaded of={loaded}>
        {(sessions) => (
          <>
            {sessions.map((one) => (
              <Card key={one.id}>
                <View accessible style={styles.line}>
                  <Text style={styles.strong}>{deviceLabel(one)}</Text>
                  {one.current ? <Text>{t("en", "sessions.current")}</Text> : null}
                  <Text variant="bodySmall" emphasis="secondary">
                    {t("en", "sessions.times", {
                      lastUsed: second(one.lastSeenAt),
                      signedIn: second(one.signedInAt),
                    })}
                  </Text>
                </View>
              </Card>
            ))}
          </>
        )}
      </WhenLoaded>
      <Text>{t("en", "phone.devices.website")}</Text>
      <Button
        look="second"
        role="link"
        label={t("en", "phone.manageOnWebsite")}
        onPress={() => void openWebsite("/me/sessions")}
      />
    </Screen>
  );
}
