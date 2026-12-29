import { t } from "@familia/copy";
import { summarizeCycles, todayHere, type CycleCalendar } from "@familia/domain";
import { space } from "@familia/tokens";
import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";

import { useDrafts } from "../../lib/drafts";
import { useMe } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { Button, Card, Heading, Row, Rows, Screen, Text, WhenLoaded } from "../../ui";

import { isSavingDay, unsavedDays, useForgetDays } from "./drafts";
import { Estimates, useDayInWords } from "./Estimates";
import { Month } from "./Month";
import { usePage } from "./parts/use-page";
import { Settings, TurnOn } from "./Settings";
import { useCycle } from "./use-cycle";

export function CycleScreen() {
  const calendar = useCycle();
  const page = usePage();
  const forgetDays = useForgetDays();
  const { reload } = calendar;
  useReloadOnceSaved(reload);

  async function onDeleteAll() {
    // Also what was not saved: they asked for all of it to be gone.
    forgetDays();
    await reload();
    page.turn(t("en", "cycle.deleteAll.done"));
  }

  return (
    // Another one if it was turned on or off: then it begins at the top.
    <Screen key={`${page.key} ${calendar.data?.on}`}>
      {page.said ? <Text>{page.said}</Text> : null}
      <WhenLoaded of={calendar}>
        {(data) =>
          data.on ? (
            <>
              <Text emphasis="secondary">{t("en", "cycle.private")}</Text>
              <Calendar calendar={data} />
              <Settings calendar={data} onChanged={reload} onDeleteAll={onDeleteAll} />
            </>
          ) : (
            <TurnOn calendar={data} onChanged={reload} onDeleteAll={onDeleteAll} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

/** They can leave a day before it is saved. Then it is not here yet when they come back. */
function useReloadOnceSaved(reload: () => Promise<void>) {
  const isHere = useIsFocused();
  const isSaving = isSavingDay(useDrafts().all);
  const wasSaving = useRef(isSaving);
  useEffect(() => {
    if (wasSaving.current && !isSaving && isHere) void reload();
    wasSaving.current = isSaving;
  }, [isSaving, isHere, reload]);
}

function Calendar({ calendar: { days } }: { calendar: CycleCalendar }) {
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
      {unsaved.length > 0 ? (
        <Card style={styles.card}>
          <Text style={styles.strong}>{t("en", "cycle.day.unsaved")}</Text>
          {unsaved.map((date) => (
            <Button key={date} look="second" label={inWords(date)} onPress={() => open(date)} />
          ))}
        </Card>
      ) : null}
      <Card style={styles.card}>
        <Heading>{t("en", "cycle.estimates")}</Heading>
        <Estimates estimate={estimate} />
      </Card>
      <Rows>
        <Row
          title={t("en", "cycle.past.title")}
          note={t("en", "cycle.past.about")}
          onPress={() => go.to("PastCycles")}
        />
      </Rows>
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s2 }, strong: { fontWeight: "500" } });
