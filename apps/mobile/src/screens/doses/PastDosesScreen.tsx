import { t } from "@familia/copy";
import { useState } from "react";

import { api } from "../../lib/api";
import { Button, Empty, Fold, Screen, useBack, useDayInWords, WhenLoaded } from "../../ui";

import { DoseList, WhichOne } from "./DoseList";
import { Touched } from "./Said";
import { useDoses } from "./use-doses";
import { markedInWords, zoneHere } from "./words";

/**
 * What was marked on each day. Never a score, and never that a dose was missed. It doesn't say how
 * much of it: only the amount of today is saved, and on that day it may have been another one.
 */
export function PastDosesScreen() {
  /** The last day of each part that they went back to. Without any it is the newest. */
  const [untils, setUntils] = useState<string[]>([]);
  const until = untils.at(-1);
  // Back leads to the newer days that they came from.
  useBack(() => {
    if (untils.length === 0) return false;
    setUntils(untils.slice(0, -1));
    return true;
  }, untils.length > 0);
  return (
    <Days
      // Another screen for other days, so that it begins at its top.
      key={until ?? "newest"}
      until={until}
      onOlder={(day) => setUntils([...untils, day])}
      onNewest={() => setUntils([])}
    />
  );
}

function Days({
  until,
  onOlder,
  onNewest,
}: {
  until: string | undefined;
  onOlder: (until: string) => void;
  onNewest: () => void;
}) {
  const inWords = useDayInWords();
  const loaded = useDoses(
    () => api.getDoseHistory(zoneHere(), until),
    t("en", "phone.day.pastDosesFailed"),
    (history, change) => ({
      ...history,
      days: history.days
        .map((one) => ({ ...one, doses: change(one.doses) }))
        // The only one of a day, as needed, may have been undone.
        .filter(({ doses }) => doses.length > 0),
    }),
  );
  const { page } = loaded;
  const older = loaded.data?.olderUntil;
  return (
    <Touched page={page}>
      <Screen intro={t("en", "doses.past.intro")} refresh={loaded.refresh}>
        <WhenLoaded of={loaded}>
          {({ days: all, medications, now }) => {
            // What is not due yet is not past. It is on the page for today.
            const days = all
              .map(({ day, doses }) => ({
                day,
                doses: doses.filter(({ state, at }) => state !== "open" || at <= now),
              }))
              .filter(({ doses }) => doses.length > 0);
            return days.length === 0 ? (
              <Empty kind="medications" text={t("en", "doses.past.none")} />
            ) : (
              <>
                {days.map(({ day, doses }, at) => (
                  <Fold
                    key={day}
                    title={inWords(day)}
                    state={markedInWords(doses)}
                    startsOpen={at === 0}
                  >
                    <DoseList {...{ doses, medications, page }} isInFold />
                  </Fold>
                ))}
                <WhichOne medications={medications} />
              </>
            );
          }}
        </WhenLoaded>
        {older ? (
          <Button
            look="second"
            label={t("en", "doses.past.older")}
            onPress={() => onOlder(older)}
          />
        ) : null}
        {until ? (
          <Button look="quiet" label={t("en", "doses.past.newest")} onPress={onNewest} />
        ) : null}
      </Screen>
    </Touched>
  );
}
