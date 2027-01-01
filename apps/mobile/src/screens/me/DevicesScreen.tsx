import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { keepTime } from "../../lib/one-line";
import { useLoad } from "../../lib/use-load";
import { openWebsite } from "../../lib/website";
import { Button, Part, Row, Rows, Screen, Text, WhenLoaded } from "../../ui";

import type { SessionSummary } from "@familia/sdk";

export function deviceLabel({ kind, browser, system }: SessionSummary): string {
  const what = kind === "app" ? t("en", "sessions.app") : (browser ?? t("en", "sessions.browser"));
  return system ? t("en", "sessions.deviceOn", { what, system }) : what;
}

/** Where they are signed in. Only to look at: the website signs out another device. */
export function DevicesScreen() {
  const loaded = useLoad(() => api.listSessions(), t("en", "sessions.loadFailed"));
  return (
    <Screen intro={t("en", "phone.acct.devices")} refresh={loaded.refresh} parts>
      <WhenLoaded of={loaded}>
        {(sessions) => {
          const here = sessions.filter(({ current }) => current);
          const others = sessions.filter(({ current }) => !current);
          return (
            <>
              {here.length > 0 ? <Devices sessions={here} /> : null}
              {others.length > 0 ? (
                <Part title={t("en", "phone.acct.otherDevices")}>
                  <Devices sessions={others} />
                </Part>
              ) : null}
            </>
          );
        }}
      </WhenLoaded>
      <View style={styles.website}>
        <Text>{t("en", "phone.devices.website")}</Text>
        <Button
          look="second"
          role="link"
          label={t("en", "phone.manageOnWebsite")}
          onPress={() => void openWebsite("/me/sessions")}
        />
      </View>
    </Screen>
  );
}

function Devices({ sessions }: { sessions: SessionSummary[] }) {
  const { locale } = useDates();
  // With the seconds: two devices of the same kind can have signed in within a minute.
  const words = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" });
  const second = (time: string) => keepTime(words.format(new Date(time)));
  return (
    <Rows>
      {sessions.map((one) => (
        <Row
          key={one.id}
          title={deviceLabel(one)}
          note={[
            t("en", "phone.acct.lastUsed", { time: second(one.lastSeenAt) }),
            t("en", "phone.acct.signedIn", { time: second(one.signedInAt) }),
          ]}
          tag={one.current ? { text: t("en", "phone.acct.thisPhone"), look: "done" } : undefined}
        />
      ))}
    </Rows>
  );
}

const styles = StyleSheet.create({ website: { gap: space.s3 } });
