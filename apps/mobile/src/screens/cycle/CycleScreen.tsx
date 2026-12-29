import { t } from "@familia/copy";
import { summarizeCycles, todayHere, type CycleCalendar } from "@familia/domain";
import { space } from "@familia/tokens";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useDrafts } from "../../lib/drafts";
import { useMe } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { Button, Fold, Foot, Row, Rows, Screen, Text, WhenLoaded } from "../../ui";

import { isSavingDay, unsavedDays, useForgetDays } from "./drafts";
import { EstimateLead, FertileDays, useNearDay } from "./Estimates";
import { Month } from "./Month";
import { useOnceSaved } from "./parts/use-once-saved";
import { usePage } from "./parts/use-page";
import { Settings, TurnOn } from "./Settings";
import { useCycle } from "./use-cycle";

import type { ReactNode } from "react";

export function CycleScreen() {
  const go = useGo();
  const calendar = useCycle();
  const page = usePage();
  const forgetDays = useForgetDays();
  const { reload } = calendar;
  // They can leave a day before it is saved. Then it is not here yet when they come back.
  useOnceSaved(isSavingDay(useDrafts().all), () => void reload());

  async function onTurn() {
    // The page is another one then, and would read the line about a day aloud again.
    page.hush();
    await reload();
  }

  async function onDeleteAll() {
    // Also what was not saved: they asked for all of it to be gone.
    forgetDays();
    await reload();
    page.turn(t("en", "cycle.deleteAll.done"));
  }

  return (
    <Screen
      // Another one if it was turned on or off: then it begins at the top.
      key={`${page.key} ${calendar.data?.on}`}
      said={page.said}
      // Without the icon: the month is what they come for, and it should be seen at once.
      head="compact"
      intro={t("en", "cycle.private")}
      parts
      foot={
        calendar.data?.on ? (
          <Foot>
            <Button
              label={t("en", "phone.body.addToday")}
              onPress={() => go.to("CycleDay", { date: todayHere() })}
            />
          </Foot>
        ) : null
      }
    >
      <WhenLoaded of={calendar}>
        {(data) =>
          data.on ? (
            <Calendar calendar={data}>
              <Settings
                calendar={data}
                onChanged={reload}
                onTurn={onTurn}
                onDeleteAll={onDeleteAll}
              />
            </Calendar>
          ) : (
            <TurnOn calendar={data} onChanged={reload} onTurn={onTurn} onDeleteAll={onDeleteAll} />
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
  const near = useNearDay();
  const lead = useRef<View>(null);
  const notSaved = useRef<View>(null);
  const today = todayHere();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { testersOnly } = useMe();
  const unsaved = unsavedDays(useDrafts().all, days);
  const { estimate } = summarizeCycles(days, today);
  const open = (date: string) => go.to("CycleDay", { date });

  return (
    <>
      {/* First of all, or they would believe that it is saved. */}
      {unsaved.length > 0 ? (
        <View ref={notSaved} collapsable={false}>
          <Rows>
            {unsaved.map((date) => (
              <Row
                key={date}
                title={t("en", "phone.body.unsaved", { date: near(date) })}
                note={t("en", "phone.body.unsaved.open")}
                onPress={() => open(date)}
              />
            ))}
          </Rows>
        </View>
      ) : null}
      {/* One part: on a small phone too, the week of today stands above the button. */}
      <View style={styles.main}>
        <View ref={lead} collapsable={false}>
          <EstimateLead estimate={estimate} />
        </View>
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
            {...{ lead, notSaved }}
          />
          {estimate ? null : (
            <Text variant="bodySmall" emphasis="secondary">
              {t("en", "phone.body.none.how")}
            </Text>
          )}
        </View>
      </View>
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

const styles = StyleSheet.create({ main: { gap: space.s4 }, month: { gap: space.s5 } });
