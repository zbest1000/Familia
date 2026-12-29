import { t } from "@familia/copy";
import { calendarDay, progressOn } from "@familia/domain";
import { useIsFocused } from "@react-navigation/native";
import { useRef, type RefObject } from "react";

import { api } from "../../lib/api";
import { useGo } from "../../navigation/go";
import { KeepsPlace, Row, Rows, useLoad } from "../../ui";

import { progressInWords, useDateInWords } from "./words";

import type { PregnancyProgress } from "@familia/domain";

/**
 * On Home only if the person turned it on. Until then the API doesn't even send the date. It is
 * a new one each time that they come to Home, so that nothing old shows after they turned it off.
 */
export function PregnancyHomeCard() {
  // Only how high it was, for as long as it loads.
  const last = useRef(0);
  return useIsFocused() ? <Shown last={last} /> : null;
}

/** "Week 20", as at the top of its own page. */
const weekInWords = (progress: PregnancyProgress): string =>
  progress.weeks > 0
    ? t("en", "phone.body.week", { week: progress.weeks })
    : progressInWords(progress);

function Shown({ last }: { last: RefObject<number> }) {
  const go = useGo();
  const { day } = useDateInWords();
  // Its own screen says if it can't be loaded. Here nothing is said.
  const { data } = useLoad(async () => {
    try {
      return { dueDate: (await api.pregnancyOnHome())?.dueDate };
    } catch {
      return {};
    }
  });
  const dueDate = data?.dueDate;
  const progress = dueDate ? progressOn(dueDate, calendarDay(new Date())) : null;
  return (
    <KeepsPlace last={last} isLoading={data === null}>
      {!dueDate || !progress ? null : (
        <Rows>
          <Row
            kind="weeks"
            title={t("en", "pregnancy.title")}
            note={[weekInWords(progress), t("en", "pregnancy.due", { date: day(dueDate) })]}
            onPress={() => go.to("Weeks")}
          />
        </Rows>
      )}
    </KeepsPlace>
  );
}
