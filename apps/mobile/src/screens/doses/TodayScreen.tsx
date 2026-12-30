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
import { useOffer } from "../../lib/glance/offer";
import { clockFor } from "../../lib/home-day";
import { useLocale } from "../../lib/signed-in";
import { openWebsite } from "../../lib/website";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import {
  Button,
  Buttons,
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
import { SentNotes } from "../glance/SentNotes";

import { DoseList, WhichOne } from "./DoseList";
import { Lines } from "./Lines";
import { Medicine } from "./Medicine";
import { Said, Touched, ToWhatFailed } from "./Said";
import { useDoses, type DosePage } from "./use-doses";
import { useSend } from "./use-send";
import { markedInWords, refillInWords, scheduleInWords, shownIn, zoneHere } from "./words";

const MEDICATIONS = recordRoutes("medications");

/** Today's doses. The day may have changed since, so it loads again when they come back. */
export const useToday = () => useLoad(askToday, t("en", "phone.home.dosesFailed"));
const askToday = () => api.getMedicationDay(zoneHere());

/** What to take today, from morning to night, with a tap to mark it. */
export function TodayScreen() {
  const locale = useLocale();
  const go = useGo();
  const now = useNow();
  const loaded = useDoses(askToday, t("en", "phone.home.dosesFailed"), (answer, change) => ({
    ...answer,
    doses: change(answer.doses),
  }));
  const { data: day, refresh, page } = loaded;

  // The page may stay open over midnight.
  const today = dayOf(now);
  const asked = useRef(today);
  useEffect(() => {
    if (asked.current === today) return;
    asked.current = today;
    void refresh();
  }, [today, refresh]);

  // The phone knows the day also while it loads, and if that fails.
  const intro = [
    wholeDayInWords(locale, day ? dayOfDose(day.now) : today),
    day && markedInWords(day.doses),
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <Touched page={page}>
      <Screen intro={intro} refresh={refresh} parts>
        <WidgetOffer />
        <SentNotes about="doses" />
        <WhenLoaded of={loaded}>
          {(shown) => <Day day={shown} clock={clockFor(now, shown.now)} page={page} />}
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
    </Touched>
  );
}

/** Once, for someone who comes from a widget that says nothing yet. */
function WidgetOffer() {
  const go = useGo();
  const { isShown, close } = useOffer();
  if (!isShown) return null;
  return (
    <Card style={styles.card}>
      <Text>{t("en", "phone.out.offer")}</Text>
      <Buttons>
        <Button
          compact
          look="second"
          label={t("en", "phone.out.offer.choose")}
          onPress={() => {
            close();
            go.to("Glance");
          }}
        />
        <Button compact look="quiet" label={t("en", "action.notNow")} onPress={close} />
      </Buttons>
    </Card>
  );
}

function Day({ day, clock, page }: { day: MedicationDay; clock: string; page: DosePage }) {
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
        <DoseList {...{ doses, medications, clock, page }} />
      ) : hasNoTimes ? null : (
        <NoDoses hasMedications={current.length > 0} />
      )}
      {asNeeded.length > 0 ? (
        <Part title={t("en", "doses.asNeeded")}>
          <Rows>
            {asNeeded.map((medication) => (
              <AsNeeded key={medication.id} medication={medication} page={page} />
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
            state={String(current.length)}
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

function AsNeeded({ medication, page }: { medication: DayMedication; page: DosePage }) {
  const locale = useLocale();
  const { id } = medication;
  const { busy, said, send } = useSend(`as-needed:${id}`, page);
  const { name, about, label } = shownIn(medication, locale);
  return (
    <View style={styles.asNeeded}>
      <ToWhatFailed said={said} />
      <Medicine name={name} about={about} gap={space.s3}>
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
      </Medicine>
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
});
