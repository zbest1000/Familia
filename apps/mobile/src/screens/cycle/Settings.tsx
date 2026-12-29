import { t } from "@familia/copy";
import { isCycleOff } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { whyFailed } from "../../lib/why-failed";
import { Button, Card, Heading, Problem, Text } from "../../ui";

import { AskFirst } from "./parts/AskFirst";
import { Switch } from "./parts/Switch";
import { say } from "./parts/use-page";

import type { CycleCalendar, CycleSettings } from "@familia/domain";

type Props = {
  calendar: CycleCalendar;
  /** After a change that the API has saved. Gets the calendar again. */
  onChanged: () => Promise<void>;
  onDeleteAll: () => Promise<void>;
};

/** Changes the settings, one at a time, and says why if it can't. */
function useChange(onChanged: () => Promise<void>) {
  const [busy, setBusy] = useState<keyof CycleSettings | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  async function change(what: Partial<CycleSettings>) {
    setBusy("on" in what ? "on" : "showOnHome");
    setProblem(null);
    try {
      await api.changeCycleSettings(what);
      await onChanged();
    } catch (err) {
      // Turned off somewhere else: trying again would fail each time.
      if (await isCycleOff(err)) await onChanged();
      else setProblem(say(whyFailed(err, t("en", "cycle.settings.failed"))));
    }
    setBusy(null);
  }
  return { busy, problem, change };
}

function DeleteAll({ onDeleteAll }: Pick<Props, "onDeleteAll">) {
  return (
    <AskFirst
      open={t("en", "cycle.deleteAll")}
      title={t("en", "cycle.deleteAll.title")}
      yes={t("en", "cycle.deleteAll")}
      no={t("en", "cycle.delete.no")}
      failed={t("en", "cycle.delete.failed")}
      onYes={async () => {
        await api.deleteAllCycleDays();
        await onDeleteAll();
      }}
    >
      <Text>{t("en", "cycle.deleteAll.about")}</Text>
    </AskFirst>
  );
}

/** For someone who has not turned it on, or turned it off again. */
export function TurnOn({ calendar, onChanged, onDeleteAll }: Props) {
  const { busy, problem, change } = useChange(onChanged);
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "cycle.off.title")}</Heading>
      <Text>{t("en", "cycle.off.about")}</Text>
      <Text>{t("en", "cycle.private")}</Text>
      <Text>{t("en", "cycle.off.choice")}</Text>
      {calendar.hasDays ? <Text>{t("en", "cycle.off.kept")}</Text> : null}
      <Button
        label={t("en", "cycle.turnOn")}
        busy={busy !== null}
        onPress={() => void change({ on: true })}
      />
      <Problem text={problem} />
      {calendar.hasDays ? <DeleteAll onDeleteAll={onDeleteAll} /> : null}
    </Card>
  );
}

export function Settings({ calendar, onChanged, onDeleteAll }: Props) {
  const { busy, problem, change } = useChange(onChanged);
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "cycle.settings")}</Heading>
      <Switch
        label={t("en", "cycle.home")}
        about={t("en", "cycle.home.about")}
        isOn={calendar.showOnHome}
        busy={busy !== null}
        onChange={(showOnHome) => void change({ showOnHome })}
      />
      <Problem text={problem} />
      <View style={styles.part}>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "cycle.turnOff.about")}
        </Text>
        <Button
          look="second"
          label={t("en", "cycle.turnOff")}
          busy={busy === "on"}
          disabled={busy !== null}
          onPress={() => void change({ on: false })}
        />
      </View>
      {calendar.hasDays ? <DeleteAll onDeleteAll={onDeleteAll} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s4 }, part: { gap: space.s2 } });
