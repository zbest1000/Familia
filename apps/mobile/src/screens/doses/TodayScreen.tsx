import { t } from "@familia/copy";
import { dayOfDose, needsRefillSoon, type DayMedication } from "@familia/domain";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useLocale } from "../../lib/signed-in";
import { openWebsite } from "../../lib/website";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import {
  Button,
  Card,
  Empty,
  Heading,
  Loading,
  LoadFailed,
  Rows,
  Screen,
  Text,
  useLoad,
} from "../../ui";
import { dayInWords } from "../daily/words";

import { DoseList, WhichOne } from "./DoseList";
import { Said } from "./Said";
import { useSend } from "./use-send";
import { refillInWords, scheduleInWords, shownIn, zoneHere } from "./words";

import type { ReactNode } from "react";

const MEDICATIONS = recordRoutes("medications");

/** Today's doses. The day may have changed since, so it loads again when they come back. */
export const useToday = () =>
  useLoad(() => api.getMedicationDay(zoneHere()), t("en", "doses.loadFailed"));

/** What to take today, with a tap to mark it. */
export function TodayScreen() {
  const locale = useLocale();
  const go = useGo();
  const { data: day, failed, reload } = useToday();
  const current = day?.medications.filter(({ isCurrent }) => isCurrent) ?? [];
  const asNeeded = current.filter(({ schedule }) => schedule?.kind === "as_needed");
  const soon = current.filter(needsRefillSoon);

  return (
    <Screen {...(day && { intro: dayInWords(locale, dayOfDose(day.now)) })}>
      {/* What was there before stays below it, but it may be out of date. */}
      {failed ? <LoadFailed message={failed} onRetry={() => void reload()} /> : null}
      {!day && !failed ? <Loading /> : null}
      {day ? (
        <>
          {day.doses.length > 0 ? (
            <DoseList doses={day.doses} medications={day.medications} reload={reload} />
          ) : (
            <Empty text={t("en", current.length > 0 ? "doses.none" : "doses.noMedications")}>
              {current.length > 0 ? null : (
                <Button
                  label={t("en", "medications.add")}
                  onPress={() => go.to(MEDICATIONS.add, { kind: "medications" })}
                />
              )}
            </Empty>
          )}
          <Part title={t("en", "doses.asNeeded")} of={asNeeded}>
            {(medication) => <AsNeeded medication={medication} reload={reload} />}
          </Part>
          <Part title={t("en", "doses.refillSoon")} of={soon}>
            {(medication) => (
              <Words
                name={shownIn(medication, locale).label}
                lines={[medication.refill && refillInWords(locale, medication.refill)]}
              />
            )}
          </Part>
          <Part title={t("en", "doses.mine")} of={current}>
            {(medication) => {
              const { name, about } = shownIn(medication, locale);
              const { schedule, refill } = medication;
              const refillIs = refill && refillInWords(locale, refill);
              return (
                <Words name={name} lines={[about, scheduleInWords(locale, schedule), refillIs]} />
              );
            }}
          </Part>
          <WhichOne medications={day.medications} />
          {current.length > 0 ? (
            <Card style={styles.card}>
              <Text>{t("en", "phone.doses.set.about")}</Text>
              <Button
                look="second"
                role="link"
                label={t("en", "phone.doses.set")}
                accessibilityHint={t("en", "phone.onWebsite.hint")}
                onPress={() => void openWebsite("/records/doses")}
              />
            </Card>
          ) : null}
        </>
      ) : null}
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "doses.note")}
      </Text>
      <Button look="quiet" label={t("en", "doses.past.title")} onPress={() => go.to("PastDoses")} />
    </Screen>
  );
}

/** Some of the medications below a title. Nothing if there are none. */
function Part({
  title,
  of,
  children,
}: {
  title: string;
  of: DayMedication[];
  children: (medication: DayMedication) => ReactNode;
}) {
  if (of.length === 0) return null;
  return (
    <View style={styles.part}>
      <Heading>{title}</Heading>
      <Rows>
        {of.map((medication) => (
          <View key={medication.id} style={styles.row}>
            {children(medication)}
          </View>
        ))}
      </Rows>
    </View>
  );
}

function Words({ name, lines }: { name: string; lines: (string | null)[] }) {
  return (
    <View accessible>
      <Text style={styles.name}>{name}</Text>
      {lines.map((line, at) =>
        line ? (
          <Text key={at} variant="bodySmall" emphasis="secondary">
            {line}
          </Text>
        ) : null,
      )}
    </View>
  );
}

function AsNeeded({
  medication,
  reload,
}: {
  medication: DayMedication;
  reload: () => Promise<void>;
}) {
  const locale = useLocale();
  const { id } = medication;
  const { busy, said, send } = useSend(`as-needed:${id}`, reload);
  const { name, about, label } = shownIn(medication, locale);
  return (
    <View style={styles.asNeeded}>
      <Words name={name} lines={[about]} />
      <Button
        look="second"
        label={t("en", "doses.asNeeded.now")}
        accessibilityLabel={t("en", "doses.asNeeded.now.label", { name: label })}
        busy={busy}
        onPress={() =>
          void send(
            // If the answer got lost, the next try soon after is the same one.
            (draftId) => api.markDose({ medicationId: id, draftId, timeZone: zoneHere() }),
            { done: t("en", "state.saved"), show: true },
          )
        }
      />
      <Said said={said} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  part: { gap: space.s2 },
  row: { padding: space.s4 },
  name: { fontWeight: "500", fontSize: 18, lineHeight: 25 },
  asNeeded: { gap: space.s3 },
});
