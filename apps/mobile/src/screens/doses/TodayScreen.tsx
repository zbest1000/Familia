import { t } from "@familia/copy";
import {
  dayOfDose,
  needsRefillSoon,
  type DayMedication,
  type MedicationDay,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { dayOf, wholeDayInWords } from "../../lib/dates";
import { clockFor } from "../../lib/home-day";
import { useLocale } from "../../lib/signed-in";
import { openWebsite } from "../../lib/website";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import {
  Button,
  Card,
  Closing,
  Empty,
  Fold,
  Part,
  Row,
  Rows,
  Screen,
  Text,
  useLoad,
  useNow,
  WhenLoaded,
} from "../../ui";

import { DoseList, WhichOne } from "./DoseList";
import { Lines } from "./Lines";
import { Said } from "./Said";
import { useReload, useSend } from "./use-send";
import { markedInWords, refillInWords, scheduleInWords, shownIn, zoneHere } from "./words";

const MEDICATIONS = recordRoutes("medications");

/** Today's doses. The day may have changed since, so it loads again when they come back. */
export const useToday = () =>
  useLoad(() => api.getMedicationDay(zoneHere()), t("en", "doses.loadFailed"));

/** What to take today, from morning to night, with a tap to mark it. */
export function TodayScreen() {
  const locale = useLocale();
  const go = useGo();
  const now = useNow();
  const loaded = useToday();
  const { data: day, refresh } = loaded;
  const reload = useReload(loaded.reload);

  // The page may stay open over midnight.
  const today = dayOf(now);
  const asked = useRef(today);
  useEffect(() => {
    if (asked.current === today) return;
    asked.current = today;
    void refresh();
  }, [today, refresh]);

  const intro = day
    ? [wholeDayInWords(locale, dayOfDose(day.now)), markedInWords(day.doses)]
        .filter(Boolean)
        .join("\n")
    : undefined;
  return (
    <Screen intro={intro} refresh={refresh} parts>
      <WhenLoaded of={loaded}>
        {(shown) => <Day day={shown} clock={clockFor(now, shown.now)} reload={reload} />}
      </WhenLoaded>
      <View style={styles.end}>
        <Button
          look="quiet"
          label={t("en", "doses.past.title")}
          onPress={() => go.to("PastDoses")}
        />
        <Closing>{t("en", "doses.note")}</Closing>
      </View>
    </Screen>
  );
}

function Day({
  day,
  clock,
  reload,
}: {
  day: MedicationDay;
  clock: string;
  reload: () => Promise<void>;
}) {
  const locale = useLocale();
  const { doses, medications } = day;
  const current = medications.filter(({ isCurrent }) => isCurrent);
  const asNeeded = current.filter(({ schedule }) => schedule?.kind === "as_needed");
  const soon = current.filter(needsRefillSoon);
  const hasNoTimes = current.length > 0 && current.every(({ schedule }) => !schedule);
  return (
    <>
      {hasNoTimes ? <SetTimes /> : null}
      {doses.length > 0 ? (
        <DoseList {...{ doses, medications, clock, reload }} />
      ) : hasNoTimes ? null : (
        <NoDoses hasMedications={current.length > 0} />
      )}
      {asNeeded.length > 0 ? (
        <Part title={t("en", "doses.asNeeded")}>
          <Rows>
            {asNeeded.map((medication) => (
              <AsNeeded key={medication.id} medication={medication} reload={reload} />
            ))}
          </Rows>
        </Part>
      ) : null}
      {soon.length > 0 ? (
        <Part title={t("en", "doses.refillSoon")}>
          <Rows>
            {soon.map((medication) => {
              const { name, about } = shownInRefill(medication, locale);
              const refill = medication.refill && refillInWords(locale, medication.refill);
              return (
                <Row
                  key={medication.id}
                  title={name}
                  note={[about, refill].filter((line) => line !== null)}
                />
              );
            })}
          </Rows>
        </Part>
      ) : null}
      {current.length > 0 ? (
        <View style={styles.mine}>
          <Fold
            title={t("en", "doses.mine")}
            summary={String(current.length)}
            // One without dose times is not in the day above, and they may wonder where it is.
            mustOpen={current.some(({ schedule }) => !schedule)}
          >
            <Lines>
              {current.map((medication) => (
                <Mine key={medication.id} medication={medication} />
              ))}
            </Lines>
          </Fold>
          <WhichOne medications={medications} />
          {hasNoTimes ? null : (
            <View style={styles.set}>
              <Text variant="bodySmall" emphasis="secondary">
                {t("en", "phone.doses.set.about")}
              </Text>
              <OpenTimes look="second" />
            </View>
          )}
        </View>
      ) : (
        <WhichOne medications={medications} />
      )}
    </>
  );
}

/** The dose is in the list above already. Of a sensitive one, the day tells several apart. */
function shownInRefill(medication: DayMedication, locale: string) {
  const { name, about, label } = shownIn(medication, locale);
  return { name, about: label === name ? null : about };
}

/** First on the page, because without dose times it can't show a day. */
function SetTimes() {
  return (
    <Card style={styles.card}>
      <Text variant="h3">{t("en", "phone.day.noTimes")}</Text>
      <Text emphasis="secondary">{t("en", "phone.doses.set.about")}</Text>
      <OpenTimes look="main" />
    </Card>
  );
}

const OpenTimes = ({ look }: { look: "main" | "second" }) => (
  <Button
    look={look}
    compact
    role="link"
    label={t("en", "phone.doses.set")}
    accessibilityHint={t("en", "phone.onWebsite.hint")}
    onPress={() => void openWebsite("/records/doses")}
  />
);

function NoDoses({ hasMedications }: { hasMedications: boolean }) {
  const go = useGo();
  if (hasMedications) return <Empty text={t("en", "doses.none")} />;
  return (
    <Empty kind="medications" text={t("en", "doses.noMedications")}>
      <Button
        label={t("en", "medications.add")}
        onPress={() => go.to(MEDICATIONS.add, { kind: "medications" })}
      />
    </Empty>
  );
}

/** One that they take now: how much, at what times, and when they need more. */
function Mine({ medication }: { medication: DayMedication }) {
  const locale = useLocale();
  const { name, about } = shownIn(medication, locale);
  const { schedule, refill } = medication;
  const lines = [
    about,
    scheduleInWords(locale, schedule),
    refill && refillInWords(locale, refill),
  ].filter((line) => line !== null);
  return (
    <View accessible>
      <Text strong>{name}</Text>
      {lines.map((line, at) => (
        <Text key={at} variant="bodySmall" emphasis="secondary">
          {line}
        </Text>
      ))}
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
      <View style={styles.line}>
        <View accessible style={styles.what}>
          <Text strong>{name}</Text>
          {about ? (
            <Text variant="bodySmall" emphasis="secondary">
              {about}
            </Text>
          ) : null}
        </View>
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
      </View>
      <Said said={said} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  mine: { gap: space.s4 },
  set: { gap: space.s3 },
  end: { gap: space.s2 },
  asNeeded: { gap: space.s2, paddingHorizontal: space.s4, paddingVertical: space.s3 },
  // The button goes below the name if both don't fit.
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.s3 },
  what: { flexGrow: 1, flexShrink: 1 },
});
