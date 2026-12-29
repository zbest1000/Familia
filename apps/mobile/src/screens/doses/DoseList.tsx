import { t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { isNotFound } from "@familia/sdk";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import { Button, Rows, Text } from "../../ui";
import { clockInWords } from "../daily/words";

import { Said } from "./Said";
import { useSend } from "./use-send";
import { shownIn, zoneHere } from "./words";

import type { DayDose, DayMedication, DoseMedication, DoseState } from "@familia/domain";

const STATES = {
  taken: "doses.taken",
  skipped: "doses.skipped",
  not_recorded: "doses.notRecorded",
} as const;

type Listed = DoseMedication & Partial<DayMedication>;

/** The doses of one day. */
export function DoseList({
  doses,
  medications,
  reload,
}: {
  doses: DayDose[];
  medications: Listed[];
  reload: () => Promise<void>;
}) {
  const byId = new Map(medications.map((one) => [one.id, one]));
  return (
    <Rows>
      {doses.map((dose) => {
        const medication = byId.get(dose.medicationId);
        // Several can be taken as needed in one minute.
        const key = `${dose.medicationId} ${dose.at} ${dose.asNeeded ? dose.markId : ""}`;
        return medication ? (
          <Dose key={key} {...{ dose, medication, reload }} name={`dose:${key}`} />
        ) : null;
      })}
    </Rows>
  );
}

/** One dose, with a tap to mark it, and one to undo that. */
function Dose({
  dose,
  medication,
  name,
  reload,
}: {
  dose: DayDose;
  medication: Listed;
  name: string;
  reload: () => Promise<void>;
}) {
  const locale = useLocale();
  const { busy, said, send } = useSend(name, reload);
  const { medicationId, at, asNeeded, state, markId } = dose;
  const shown = shownIn(medication, locale);
  const time = clockInWords(locale, at);
  const label = { name: shown.label, time };

  const mark = (to: DoseState) =>
    void send(() => api.markDose({ medicationId, dueAt: at, state: to, timeZone: zoneHere() }), {
      done: t("en", `doses.${to}.label`, label),
    });
  const undo = (id: string) =>
    void send(
      () =>
        api.undoDoseMark(id).catch((err: unknown) => {
          // Undone already is what they asked for.
          if (!isNotFound(err)) throw err;
        }),
      { done: t("en", "state.saved") },
    );

  return (
    <View style={styles.dose}>
      <View accessible>
        <Text style={styles.time}>{time}</Text>
        <Text>{shown.name}</Text>
        {shown.about ? (
          <Text variant="bodySmall" emphasis="secondary">
            {shown.about}
          </Text>
        ) : null}
        {state === "open" ? null : (
          <Text
            emphasis={markId ? "primary" : "secondary"}
            {...(markId ? { style: styles.marked } : {})}
          >
            {/* eslint-disable-next-line security/detect-object-injection -- one of three names */}
            {t("en", asNeeded ? "doses.takenAsNeeded" : STATES[state])}
          </Text>
        )}
      </View>
      <View style={styles.buttons}>
        {markId ? (
          <Button
            look="second"
            label={t("en", "action.undo")}
            accessibilityLabel={t("en", "doses.undo.label", label)}
            busy={busy}
            onPress={() => undo(markId)}
          />
        ) : (
          <>
            <Button
              label={t("en", "doses.taken")}
              accessibilityLabel={t("en", "doses.taken.label", label)}
              disabled={busy}
              onPress={() => mark("taken")}
            />
            <Button
              look="second"
              label={t("en", "doses.skipped")}
              accessibilityLabel={t("en", "doses.skipped.label", label)}
              disabled={busy}
              onPress={() => mark("skipped")}
            />
          </>
        )}
      </View>
      <Said said={said} />
    </View>
  );
}

/** Where a sensitive one says its name, if there is one: no list here does. */
export function WhichOne({ medications }: { medications: DoseMedication[] }) {
  const go = useGo();
  if (!medications.some(isSensitive)) return null;
  return (
    <Button
      look="quiet"
      label={t("en", "phone.doses.whichOne")}
      onPress={() => go.to(recordRoutes("medications").list, { kind: "medications" })}
    />
  );
}

const styles = StyleSheet.create({
  dose: { padding: space.s4, gap: space.s3 },
  time: { fontWeight: "500", fontSize: 18, lineHeight: 25 },
  marked: { fontWeight: "600" },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
});
