import { t } from "@familia/copy";
import { needsRefillSoon } from "@familia/domain";
import { space } from "@familia/tokens";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { dayOf, useNow } from "../../lib/dates";
import {
  clockFor,
  countMarked,
  dueDoses,
  linesOfDay,
  splitAtNow,
  visitsToday,
  type DayLine,
} from "../../lib/home-day";
import { useMyHealth } from "../../lib/my-health";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import { Button, Buttons, colors, Icon, ICONS, LoadFailed, Part, Sun, Tag, Text } from "../../ui";
import { MIN_TARGET } from "../../ui/looks";
import { clockInWords } from "../daily/words";

import { useToday } from "./TodayScreen";

/** Off, Home says only how many are left to mark, and not at what times. The owner may prefer it. */
const SHOW_TIMES_ON_HOME = true;
/** With more times than this, those before now are behind one line. */
const MOST_TIMES = 5;

const VISITS = recordRoutes("visits");

/**
 * "Today" on Home: the day from morning to night, with the sun at now. Others can see that screen,
 * so it says at what times and how many, and never what. Nothing can be marked here: without a
 * name one could mark the wrong one.
 */
export function DosesCard() {
  const go = useGo();
  const now = useNow();
  const { lists } = useMyHealth();
  const { day, failed, isOld, reload } = useDosesOf(dayOf(now));
  const visits = useMemo(() => visitsToday(lists.data?.visits ?? [], now), [lists.data, now]);

  const doses = day ? dueDoses(day.doses) : [];
  const hasMedications = day?.medications.some(({ isCurrent }) => isCurrent) ?? false;
  const isRefillSoon = day?.medications.some(needsRefillSoon) ?? false;
  const isAboutDoses = doses.length > 0 || hasMedications || isRefillSoon;
  if (!failed && !isAboutDoses && visits.length === 0) return null;

  const clock = clockFor(now, day?.now);
  const lines = linesOfDay(SHOW_TIMES_ON_HOME ? doses : [], visits, clock);
  const [visit] = visits;
  return (
    <Part
      title={t("en", "phone.home.today")}
      action={
        SHOW_TIMES_ON_HOME && doses.length > 0 ? (
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "phone.home.marked", { count: countMarked(doses), all: doses.length })}
          </Text>
        ) : undefined
      }
    >
      {failed ? (
        <LoadFailed message={t("en", "phone.home.dosesFailed")} onRetry={() => void reload()} />
      ) : null}
      {isOld ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "phone.ui.maybeOld")}
        </Text>
      ) : null}
      {lines.length > 0 ? <Day lines={lines} clock={clock} /> : null}
      {day && doses.length === 0 && hasMedications ? (
        <Text emphasis="secondary">{t("en", "phone.home.noTimes")}</Text>
      ) : null}
      {!SHOW_TIMES_ON_HOME && doses.length > 0 ? (
        <Left count={doses.length - countMarked(doses)} />
      ) : null}
      {isRefillSoon ? <Tag look="soon" text={t("en", "doses.home.refill")} /> : null}
      <Buttons>
        {isAboutDoses ? (
          <Button look="second" label={t("en", "doses.home.open")} onPress={() => go.to("Doses")} />
        ) : null}
        {visit ? (
          <Button
            look="quiet"
            label={t("en", "home.nextVisit.open")}
            onPress={() =>
              visits.length === 1
                ? go.to(VISITS.one, { kind: "visits", id: visit.id })
                : go.to(VISITS.list, { kind: "visits" })
            }
          />
        ) : null}
      </Buttons>
    </Part>
  );
}

const Left = ({ count }: { count: number }) => (
  <Text>{count > 0 ? t("en", "doses.home.left", { count }) : t("en", "doses.home.none")}</Text>
);

/**
 * The doses of today. Home stays open over midnight, and then the ones of yesterday are not shown
 * as if they were those of today, also not without a connection.
 */
function useDosesOf(today: string) {
  const loaded = useToday();
  const { data, refresh } = loaded;
  // On which day of this phone they came: its clock may be wrong, and then the API still knows.
  const came = useRef<{ data: typeof data; on: string }>({ data: null, on: today });
  if (came.current.data !== data) came.current = { data, on: today };
  const isOfToday = came.current.on === today;

  const asked = useRef(today);
  useEffect(() => {
    if (asked.current === today) return;
    asked.current = today;
    void refresh();
  }, [today, refresh]);

  const isLost = Boolean(loaded.failed) || loaded.isOld;
  const day = isOfToday ? data : null;
  return {
    day,
    /** There is nothing to show. */
    failed: isLost && day === null,
    /** There is, but nobody knows whether it is still so. */
    isOld: isLost && day !== null,
    reload: loaded.reload,
  };
}

/** From morning to night. The sun is where they are. */
function Day({ lines, clock }: { lines: DayLine[]; clock: string }) {
  const [showsAll, setShowsAll] = useState(false);
  const locale = useLocale();
  const [before, after] = splitAtNow(lines, clock);
  const isOver = before.filter(({ at }) => at !== null);
  // One that is earlier is as short as what would be behind it.
  const folds = lines.length > MOST_TIMES && isOver.length > 1;
  const shown = folds && !showsAll ? before.filter(({ at }) => at === null) : before;
  const isFirst = !folds && shown.length === 0;
  return (
    <View>
      {folds ? (
        <Earlier lines={isOver} isOpen={showsAll} onPress={() => setShowsAll(!showsAll)} />
      ) : null}
      {shown.map((line, at) => (
        <Line key={at} line={line} isFirst={!folds && at === 0} />
      ))}
      <View
        accessible
        accessibilityLabel={`${t("en", "phone.ui.now")}, ${clockInWords(locale, clock)}`}
        style={styles.line}
      >
        <Rail isFirst={isFirst} isLast={after.length === 0}>
          <Sun size={14} />
        </Rail>
        <Text strong>{t("en", "phone.ui.now")}</Text>
        <Text variant="value">{clockInWords(locale, clock)}</Text>
        <View style={styles.rule} />
      </View>
      {after.map((line, at) => (
        <Line key={at} line={line} isLast={at === after.length - 1} />
      ))}
    </View>
  );
}

/** What is due at one time, or a visit. */
function Line({
  line,
  isFirst = false,
  isLast = false,
}: {
  line: DayLine;
  isFirst?: boolean;
  isLast?: boolean;
}) {
  const locale = useLocale();
  const visit = t("en", "phone.home.visit");
  const about = line.is === "visit" ? visit : countInWords(line.state, line.count);
  const time = line.at === null ? visit : clockInWords(locale, line.at);
  const says = [...new Set([time, about])];
  const isDone = line.is === "doses" && line.state === "marked";
  const isLater = line.is === "doses" && line.state === "later";
  return (
    <View accessible accessibilityLabel={says.join(", ")} style={styles.line}>
      <Rail {...{ isFirst, isLast }}>
        <View style={[styles.point, isDone && styles.done, isLater && styles.later]} />
      </Rail>
      <View style={styles.says}>
        <Text variant="value">{time}</Text>
        {says.length > 1 ? (
          <Text
            variant="bodySmall"
            // What is left to do is a little stronger than what is done, and never red.
            emphasis={line.is === "doses" && line.state !== "toMark" ? "secondary" : "primary"}
          >
            {about}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const countInWords = (state: "marked" | "toMark" | "later", count: number) =>
  t("en", `phone.home.time.${state}`, { count });

/** The times before now, as one line that opens them. It says if something of it is not marked. */
function Earlier({
  lines,
  isOpen,
  onPress,
}: {
  lines: DayLine[];
  isOpen: boolean;
  onPress: () => void;
}) {
  const count = (state: "marked" | "toMark") =>
    lines.reduce(
      (sum, line) => sum + (line.is === "doses" && line.state === state ? line.count : 0),
      0,
    );
  const [toMark, marked] = [count("toMark"), count("marked")];
  const title = t("en", "phone.home.earlier", { count: lines.length });
  const about =
    toMark > 0
      ? countInWords("toMark", toMark)
      : marked > 0
        ? countInWords("marked", marked)
        : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, about].filter(Boolean).join(", ")}
      accessibilityState={{ expanded: isOpen }}
      onPress={onPress}
      android_ripple={{ color: colors.hairline }}
      style={({ pressed }) => [styles.line, pressed && Platform.OS === "ios" && styles.pressed]}
    >
      <Rail isFirst>
        <View style={[styles.point, toMark === 0 && styles.done]} />
      </Rail>
      <View style={styles.says}>
        <Text>{title}</Text>
        {about ? (
          <Text variant="bodySmall" emphasis={toMark > 0 ? "primary" : "secondary"}>
            {about}
          </Text>
        ) : null}
      </View>
      <View style={isOpen ? styles.up : styles.down}>
        <Icon lines={ICONS.goOn} color={colors.chevron} size={20} />
      </View>
    </Pressable>
  );
}

/** The upright line that joins the times, with a point on it. */
function Rail({
  isFirst = false,
  isLast = false,
  children,
}: {
  isFirst?: boolean;
  isLast?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.rail}>
      <View style={[styles.joins, isFirst && styles.fromHere, isLast && styles.toHere]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    minHeight: MIN_TARGET,
    flexDirection: "row",
    alignItems: "center",
    columnGap: space.s3,
  },
  rail: { width: 16, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  joins: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: colors.edge,
  },
  fromHere: { top: "50%" },
  toHere: { bottom: "50%" },
  point: {
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.text,
    backgroundColor: colors.page,
  },
  done: { backgroundColor: colors.text },
  // Nothing to do yet, so it is quieter than one that is not marked.
  later: { width: 7, height: 7, borderColor: colors.edge },
  // The number goes below the time if both don't fit.
  says: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space.s3,
  },
  pressed: { opacity: 0.6 },
  rule: { flex: 1, height: 1, backgroundColor: colors.hairline },
  down: { transform: [{ rotate: "90deg" }] },
  up: { transform: [{ rotate: "-90deg" }] },
});
