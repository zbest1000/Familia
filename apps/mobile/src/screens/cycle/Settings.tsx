import { t } from "@familia/copy";
import { isCycleOff } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { whyFailed } from "../../lib/why-failed";
import { Button, colors, Heading, Problem, Switch, Text } from "../../ui";

import { AskFirst } from "./parts/AskFirst";
import { say } from "./parts/use-page";

import type { CycleCalendar, CycleSettings } from "@familia/domain";

type Props = {
  calendar: CycleCalendar;
  /** After a change that the API has saved. Gets the calendar again. */
  onChanged: () => Promise<void>;
  /** The same, after it was turned on or off. */
  onTurn: () => Promise<void>;
  onDeleteAll: () => Promise<void>;
};

/** Changes the settings, one at a time, and says why if it can't. */
function useChange({ onChanged, onTurn }: Pick<Props, "onChanged" | "onTurn">) {
  const [busy, setBusy] = useState<keyof CycleSettings | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  async function change(what: Partial<CycleSettings>) {
    setBusy("on" in what ? "on" : "showOnHome");
    setProblem(null);
    try {
      await api.changeCycleSettings(what);
      await ("on" in what ? onTurn() : onChanged());
    } catch (err) {
      // Turned off somewhere else: trying again would fail each time.
      if (await isCycleOff(err)) await onTurn();
      else setProblem(say(whyFailed(err, t("en", "cycle.settings.failed"))));
    }
    setBusy(null);
  }
  return { busy, problem, change };
}

function DeleteAll({ onChanged, onDeleteAll }: Pick<Props, "onChanged" | "onDeleteAll">) {
  return (
    <AskFirst
      look="quiet"
      open={t("en", "cycle.deleteAll")}
      title={t("en", "cycle.deleteAll.title")}
      text={t("en", "cycle.deleteAll.about")}
      yes={t("en", "cycle.deleteAll")}
      no={t("en", "cycle.delete.no")}
      failed={t("en", "cycle.delete.failed")}
      send={() => api.deleteAllCycleDays()}
      isDone={async () => !(await api.getCycle()).hasDays}
      onDone={onDeleteAll}
      reload={onChanged}
    />
  );
}

/** For someone who has not turned it on, or turned it off again. */
export function TurnOn({ calendar, onChanged, onTurn, onDeleteAll }: Props) {
  const { busy, problem, change } = useChange({ onChanged, onTurn });
  return (
    <View style={styles.settings}>
      <Heading>{t("en", "cycle.off.title")}</Heading>
      <Text>{t("en", "cycle.off.about")}</Text>
      <Text>{t("en", "cycle.off.choice")}</Text>
      {calendar.hasDays ? <Text strong>{t("en", "cycle.off.kept")}</Text> : null}
      <Problem text={problem} />
      <Button
        label={t("en", "cycle.turnOn")}
        busy={busy !== null}
        onPress={() => void change({ on: true })}
      />
      {calendar.hasDays ? <DeleteAll {...{ onChanged, onDeleteAll }} /> : null}
    </View>
  );
}

/** What is in the fold of the settings. */
export function Settings({ calendar, onChanged, onTurn, onDeleteAll }: Props) {
  const { busy, problem, change } = useChange({ onChanged, onTurn });
  return (
    <View style={styles.settings}>
      <Switch
        label={t("en", "cycle.home")}
        note={t("en", "cycle.home.about")}
        isOn={calendar.showOnHome}
        busy={busy === "showOnHome"}
        disabled={busy !== null}
        onChange={(showOnHome) => void change({ showOnHome })}
      />
      <Problem text={problem} />
      {/* Apart from the switch: this is about the whole calendar, and not only about Home. */}
      <View style={styles.turnOff}>
        <Button
          look="second"
          label={t("en", "phone.body.turnOff")}
          busy={busy === "on"}
          disabled={busy !== null}
          onPress={() => void change({ on: false })}
        />
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "cycle.turnOff.about")}
        </Text>
      </View>
      {calendar.hasDays ? <DeleteAll {...{ onChanged, onDeleteAll }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  settings: { gap: space.s4 },
  turnOff: {
    gap: space.s2,
    paddingTop: space.s4,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
});
