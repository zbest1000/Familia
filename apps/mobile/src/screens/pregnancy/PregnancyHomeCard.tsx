import { t } from "@familia/copy";
import { calendarDay, progressOn } from "@familia/domain";
import { useIsFocused } from "@react-navigation/native";

import { api } from "../../lib/api";
import { useGo } from "../../navigation/go";
import { Row, Rows, useLoad } from "../../ui";

import { progressInWords, useDateInWords } from "./words";

import type { PregnancyProgress } from "@familia/domain";

/**
 * On Home only if the person turned it on. Until then the API doesn't even send the date. It is
 * a new one each time that they come to Home, so that nothing old shows after they turned it off.
 */
export const PregnancyHomeCard = () => (useIsFocused() ? <Shown /> : null);

/** "Week 20", as at the top of its own page. */
const weekInWords = (progress: PregnancyProgress): string =>
  progress.weeks > 0
    ? t("en", "phone.body.week", { week: progress.weeks })
    : progressInWords(progress);

function Shown() {
  const go = useGo();
  const { day } = useDateInWords();
  // Its own screen says if it can't be loaded. Here nothing is said.
  const { data: shown } = useLoad(() => api.pregnancyOnHome().catch(() => null));
  const progress = shown?.dueDate ? progressOn(shown.dueDate, calendarDay(new Date())) : null;
  if (!shown || !progress) return null;
  return (
    <Rows>
      <Row
        kind="weeks"
        title={t("en", "pregnancy.title")}
        note={[weekInWords(progress), t("en", "pregnancy.due", { date: day(shown.dueDate) })]}
        onPress={() => go.to("Weeks")}
      />
    </Rows>
  );
}
