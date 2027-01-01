import { t } from "@familia/copy";
import { addDays, knownInWords, todayHere } from "@familia/domain";
import { useNavigation } from "@react-navigation/native";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

import { useLocale } from "./signed-in";

const MINUTE = 60_000;

/** The calendar day of a moment, where the phone is. */
export function dayOf(moment: Date): string {
  const two = (number: number) => String(number).padStart(2, "0");
  return [moment.getFullYear(), two(moment.getMonth() + 1), two(moment.getDate())].join("-");
}

/**
 * How near a day is: "Today", "Tomorrow" or "Yesterday", and else the day and the month, with the
 * year if it is another one. For what is about now, such as doses and check-ins. Records, the
 * emergency card and legal pages always say the whole date: see `useDates` in me/dates.
 */
export function dayInWords(locale: string, day: string, today: string): string {
  if (day === today) return t("en", "phone.ui.today");
  if (day === addDays(today, 1)) return t("en", "phone.ui.tomorrow");
  if (day === addDays(today, -1)) return t("en", "phone.ui.yesterday");
  if (day.slice(0, 4) !== today.slice(0, 4)) return knownInWords(locale, day);
  return withoutYear(locale, day);
}

/**
 * The day and the month of a day that is near, such as "January 25" at the end of December. The year
 * only if it could be another one.
 */
export function nearDayInWords(locale: string, day: string, today: string): string {
  const isNear = day <= addDays(today, 180) && day >= addDays(today, -180);
  return isNear ? withoutYear(locale, day) : knownInWords(locale, day);
}

const withoutYear = (locale: string, day: string): string =>
  new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00.000Z`),
  );

/** `dayInWords` for a calendar day such as "2027-03-04", or for a moment, by the clock of the phone. */
export function useDayInWords(): (day: string | Date) => string {
  const locale = useLocale();
  return useCallback(
    (day) => dayInWords(locale, typeof day === "string" ? day : dayOf(day), todayHere()),
    [locale],
  );
}

/**
 * The time now, by the clock of the phone. It is a new one each minute while the screen is seen, and
 * when they come back to it or to the app.
 */
export function useNow(): Date {
  const navigation = useNavigation();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined;
    const stop = () => clearTimeout(wait);
    function look() {
      stop();
      const at = new Date();
      setNow(at);
      // At the next full minute, as the clock at the top.
      wait = setTimeout(look, MINUTE - (at.getTime() % MINUTE));
    }
    const lookIfSeen = () => (navigation.isFocused() ? look() : stop());
    lookIfSeen();
    const front = AppState.addEventListener("change", (state) =>
      state === "active" ? lookIfSeen() : stop(),
    );
    const heard = [navigation.addListener("focus", look), navigation.addListener("blur", stop)];
    return () => {
      stop();
      front.remove();
      heard.forEach((leave) => leave());
    };
  }, [navigation]);
  return now;
}

/** "Tuesday, 29 December", for the day that it is. */
export const todayInWords = (locale: string, now: Date): string =>
  new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(now);

/** "Monday, 3 March 2025". */
export function wholeDayInWords(locale: string, day: string): string {
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  return `${weekday.format(new Date(`${day}T00:00:00.000Z`))}, ${knownInWords(locale, day)}`;
}

export type DatePart = "day" | "month" | "year";
const isDatePart = (type: string): type is DatePart =>
  type === "day" || type === "month" || type === "year";

/** In which order a country writes a date. A phone that can't say it gets day, month, year. */
export function orderOfDate(locale: string): DatePart[] {
  try {
    const format = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "numeric",
      year: "numeric",
    });
    const order = format
      .formatToParts(new Date(0))
      .map(({ type }) => type)
      .filter(isDatePart);
    if (new Set(order).size === 3) return order;
  } catch {
    // Not every phone has it.
  }
  return ["day", "month", "year"];
}
