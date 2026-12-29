import { t } from "@familia/copy";
import { summarizeCycles, todayHere, type CycleCalendar } from "@familia/domain";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useDrafts } from "../../lib/drafts";
import { useMe } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { Button, Fold, Heading, Row, Rows, Screen, Text, WhenLoaded } from "../../ui";

import { isSavingDay, unsavedDays, useForgetDays } from "./drafts";
import { EstimateLead, FertileDays, useDayInWords } from "./Estimates";
import { Month } from "./Month";
import { useOnceSaved } from "./parts/use-once-saved";
import { usePage } from "./parts/use-page";
import { Settings, TurnOn } from "./Settings";
import { useCycle } from "./use-cycle";

import type { ReactNode } from "react";

export function CycleScreen() {
  const calendar = useCycle();
  const page = usePage();
  const forgetDays = useForgetDays();
  const { reload } = calendar;
  // They can leave a day before it is saved. Then it is not here yet when they come back.
  useOnceSaved(isSavingDay(useDrafts().all), () => void reload());

  async function onDeleteAll() {
    // Also what was not saved: they asked for all of it to be gone.
    forgetDays();
    await reload();
    page.turn(t("en", "cycle.deleteAll.done"));
  }

  return (
    // Another one if it was turned on or off: then it begins at the top.
    <Screen key={`${page.key} ${calendar.data?.on}`} intro={t("en", "cycle.private")} parts>
      {page.said ? <Text strong>{page.said}</Text> : null}
      <WhenLoaded of={calendar}>
        {(data) =>
          data.on ? (
            <Calendar calendar={data}>
              <Settings calendar={data} onChanged={reload} onDeleteAll={onDeleteAll} />
            </Calendar>
          ) : (
            <TurnOn calendar={data} onChanged={reload} onDeleteAll={onDeleteAll} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** `children` are the settings. */
function Calendar({
  calendar: { days },
  children,
}: {
  calendar: CycleCalendar;
  children: ReactNode;
}) {
  const go = useGo();
  const inWords = useDayInWords();
  const today = todayHere();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { testersOnly } = useMe();
  const unsaved = unsavedDays(useDrafts().all, days);
  const { estimate } = summarizeCycles(days, today);
  const open = (date: string) => go.to("CycleDay", { date });

  return (
    <>
      <EstimateLead estimate={estimate} />
      <View style={styles.month}>
        <Month
          month={month}
          onMonth={setMonth}
          today={today}
          days={days}
          // The rule for the fertile days is a medical one that no doctor has reviewed.
          estimate={estimate && { ...estimate, fertile: testersOnly ? estimate.fertile : null }}
          unsaved={unsaved}
          onOpen={open}
        />
        <Button label={t("en", "phone.cycle.today")} onPress={() => open(today)} />
        {estimate ? null : (
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "phone.body.none.how")}
          </Text>
        )}
      </View>
      {unsaved.length > 0 ? (
        <View style={styles.unsaved}>
          <Heading level={3}>{t("en", "cycle.day.unsaved")}</Heading>
          <Rows>
            {unsaved.map((date) => (
              <Row key={date} title={inWords(date)} onPress={() => open(date)} />
            ))}
          </Rows>
        </View>
      ) : null}
      <FertileDays estimate={estimate} />
      <Rows>
        <Row
          title={t("en", "cycle.past.title")}
          note={t("en", "cycle.past.about")}
          onPress={() => go.to("PastCycles")}
        />
        <Fold title={t("en", "cycle.settings")}>{children}</Fold>
      </Rows>
    </>
  );
}

const styles = StyleSheet.create({ month: { gap: space.s5 }, unsaved: { gap: space.s3 } });
