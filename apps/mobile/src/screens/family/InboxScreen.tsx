import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Card, Empty, Problem, Said, Screen, Tag, Text, WhenLoaded } from "../../ui";

import { OnlyWithFamilies } from "./parts";

type Alert = {
  alertId: string;
  type: string;
  topic: string;
  sentAt: string | null;
  renderedMessage: string;
  state: string;
};

export const InboxScreen = () => (
  <OnlyWithFamilies>
    <Inbox />
  </OnlyWithFamilies>
);

/** The alerts that people sent them. Opening the page marks none of them as read. */
function Inbox() {
  const go = useGo();
  const loaded = useLoad(
    async () => (await api.listAlertInbox()) as Alert[],
    t("en", "inbox.loadFailed"),
  );
  /** Those that were marked here, which say so. */
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  return (
    <Screen intro={t("en", "inbox.intro")} refresh={loaded.refresh}>
      <WhenLoaded of={loaded}>
        {(alerts) =>
          alerts.length === 0 ? (
            <Empty text={t("en", "inbox.empty")}>
              <Text emphasis="secondary">{t("en", "inbox.emptyIntro")}</Text>
              <Button
                look="second"
                label={t("en", "home.openFamily")}
                onPress={() => go.to("Family")}
              />
            </Empty>
          ) : (
            alerts.map((alert) => (
              <One
                key={alert.alertId}
                alert={alert}
                isJustRead={read.has(alert.alertId)}
                onRead={async () => {
                  setRead((last) => new Set(last).add(alert.alertId));
                  await loaded.refresh();
                }}
              />
            ))
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function One({
  alert: { alertId, type, topic, sentAt, renderedMessage, state },
  isJustRead,
  onRead,
}: {
  alert: Alert;
  isJustRead: boolean;
  onRead: () => Promise<void>;
}) {
  const { moment } = useDates();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function onPress() {
    setBusy(true);
    setProblem(null);
    try {
      await api.acknowledgeAlert(alertId);
      await onRead();
    } catch (err) {
      setProblem(whyFailed(err, t("en", "inbox.markReadFailed")));
    }
    setBusy(false);
  }
  const isUnread = state !== "acknowledged" && !isJustRead;
  return (
    <Card style={styles.card}>
      <View style={styles.about}>
        <Tag
          text={t("en", type === "emergency" ? "inbox.kind.emergency" : "inbox.kind.update")}
          look={type === "emergency" ? "soon" : "quiet"}
        />
        {sentAt ? (
          <Text variant="bodySmall" emphasis="secondary" style={styles.when}>
            {moment(sentAt)}
          </Text>
        ) : null}
      </View>
      <Text strong>{topic}</Text>
      <Text>{renderedMessage}</Text>
      {isUnread ? (
        <Button
          look="second"
          compact
          label={t("en", "inbox.markRead")}
          accessibilityLabel={`${t("en", "inbox.markRead")}: ${topic}`}
          busy={busy}
          onPress={() => void onPress()}
        />
      ) : null}
      <Said text={isJustRead ? t("en", "inbox.markedRead") : null} />
      <Problem text={problem} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  when: { flexShrink: 1 },
  about: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.s2 },
});
