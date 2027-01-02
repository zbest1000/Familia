import { t, type CopyKey } from "@familia/copy";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { usePerson } from "../../lib/signed-in";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Heading, Note, Problem, Text } from "../../ui";
import { styles } from "../family/parts";

import type { Guardians } from "@familia/sdk";

type Notice = Guardians["notices"][number];

const textOf = ({ kind, name }: Notice): string =>
  name
    ? t("en", `teen.notice.${kind}`, { name })
    : t("en", `teen.notice.${kind}.noName` as CopyKey);

/** What the other person did, or a birthday, until they close it. Nothing if there is nothing. */
export function GuardianNotices({
  notices,
  onSeen,
}: {
  notices: Notice[];
  onSeen: () => Promise<void>;
}) {
  const { familyEnabled } = usePerson();
  const { day } = useDates();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (notices.length === 0) return null;

  async function onClose() {
    setBusy(true);
    setProblem(null);
    try {
      await api.seeGuardianNotices();
      await onSeen();
    } catch (err) {
      setProblem(whyFailed(err, t("en", "teen.notice.seenFailed")));
    }
    setBusy(false);
  }

  return (
    <Note>
      <Heading>{t("en", "teen.notice.title")}</Heading>
      {notices.map((notice) => (
        <View key={notice.id} accessible style={styles.near}>
          <Text>{textOf(notice)}</Text>
          {notice.familyProposed && familyEnabled ? (
            <Text>{t("en", "teen.notice.familyProposed")}</Text>
          ) : null}
          <Text variant="bodySmall" emphasis="secondary">
            {day(notice.createdAt)}
          </Text>
        </View>
      ))}
      <Problem text={problem} isUnsure />
      <Button
        look="second"
        label={t("en", "teen.notice.seen")}
        busy={busy}
        onPress={() => void onClose()}
      />
    </Note>
  );
}

/** On Home: only that there is something, and the way to it. Nothing if nobody knows. */
export function GuardianNewsOnHome() {
  const go = useGo();
  const { data } = useLoad(async () => (await api.guardians()).notices.length > 0);
  if (!data) return null;
  return (
    <Note>
      <Text>{t("en", "teen.notice.open")}</Text>
      <Button
        look="second"
        compact
        label={t("en", "teen.mine.title")}
        onPress={() => go.to("Guardian")}
      />
    </Note>
  );
}
