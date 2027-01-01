import { t } from "@familia/copy";
import { needsRefillSoon } from "@familia/domain";
import { space } from "@familia/tokens";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import {
  Button,
  Buttons,
  colors,
  Icon,
  ICONS,
  LoadFailed,
  Loading,
  MaybeOld,
  Part,
  Tag,
  Text,
} from "../../ui";
import { MIN_TARGET } from "../../ui/looks";
import { clockInWords } from "../daily/words";

import { NowLine } from "./NowLine";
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
  const { lists, reloadFailed, alsoReload } = useMyHealth();
  const { day, failed, isOld, reload } = useDosesOf(dayOf(now));
  const isLost = failed || isOld;
  const mine = useCallback(() => void reload(), [reload]);
  useEffect(() => (isLost ? alsoReload(mine) : undefined), [isLost, alsoReload, mine]);
  const again = () => {
    mine();
    reloadFailed(mine);
  };
  const visits = useMemo(() => visitsToday(lists.data?.visits ?? [], now), [lists.data, now]);

  const doses = day ? dueDoses(day.doses) : [];
  const hasMedications = day?.medications.some(({ isCurrent }) => isCurrent) ?? false;
  const isRefillSoon = day?.medications.some(needsRefillSoon) ?? false;
  const isAboutDoses = doses.length > 0 || hasMedications || isRefillSoon;
  // Nothing is said yet of someone who has no medications: then this part won't come.
  const mayCome = !lists.data || lists.data.medications.length > 0;
  if (!day && !failed && mayCome) {
    return (
      <Part title={t("en", "phone.home.today")}>
        <Loading as="lines" bare />
      </Part>
    );
  }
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
      {failed ? <LoadFailed message={t("en", "phone.home.dosesFailed")} onRetry={again} /> : null}
      {isOld ? <MaybeOld onRetry={again} /> : null}
      {lines.length > 0 ? (
        <Day {...{ lines, clock }} onPress={isAboutDoses ? () => go.to("Doses") : undefined} />
      ) : null}
      {day && doses.length === 0 && hasMedications ? (
        <Text emphasis="secondary">{t("en", "phone.home.noTimes")}</Text>
      ) : null}
      {!SHOW_TIMES_ON_HOME && doses.length > 0 ? (
        <Left count={doses.length - countMarked(doses)} />
      ) : null}
      {isAboutDoses || visit ? (
        <Buttons>
          {isAboutDoses ? (
            <Button
              look="second"
              label={t("en", "doses.home.open")}
              onPress={() => go.to("Doses")}
            />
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
      ) : null}
      {/* Below the button, which on a low phone would stand behind the bar with the places. */}
      {isRefillSoon ? <Tag look="soon" text={t("en", "doses.home.refill")} /> : null}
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

/**
 * From morning to night. The sun is where they are. All of it can be pressed. A screen reader reads
 * each line, and has the button below for that.
 */
function Day({
  lines,
  clock,
  onPress,
}: {
  lines: DayLine[];
  clock: string;
  onPress?: (() => void) | undefined;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const [before, after] = splitAtNow(lines, clock);
  const isOver = before.filter(({ at }) => at !== null);
  // One that is earlier is as short as what would be behind it.
  const folds = lines.length > MOST_TIMES && isOver.length > 1;
  const shown = folds && !showsAll ? before.filter(({ at }) => at === null) : before;
  const isFirst = !folds && shown.length === 0;
  return (
    <View style={styles.day}>
      {folds ? (
        <Earlier lines={isOver} isOpen={showsAll} onPress={() => setShowsAll(!showsAll)} />
      ) : null}
      <Opens onPress={onPress}>
        {shown.map((line, at) => (
          <Line key={at} line={line} isFirst={!folds && at === 0} />
        ))}
        <NowLine
          clock={clock}
          rail={(sun) => (
            <Rail isFirst={isFirst} isLast={after.length === 0}>
              {sun}
            </Rail>
          )}
          style={styles.line}
        />
        {after.map((line, at) => (
          <Line key={at} line={line} isLast={at === after.length - 1} />
        ))}
      </Opens>
    </View>
  );
}

function Opens({ onPress, children }: { onPress: (() => void) | undefined; children: ReactNode }) {
  if (!onPress) return children;
  return (
    <Pressable
      accessible={false}
      importantForAccessibility="no"
      accessibilityRole="button"
      accessibilityLabel={t("en", "doses.home.open")}
      onPress={onPress}
      android_ripple={{ color: colors.hairline }}
      style={({ pressed }) => [styles.opens, pressed && Platform.OS === "ios" && styles.pressed]}
    >
      {children}
    </Pressable>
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
  // Each line has room above and below its words. With that of the part, it would be a hole.
  day: { marginVertical: -space.s2 },
  line: {
    minHeight: MIN_TARGET,
    flexDirection: "row",
    alignItems: "center",
    columnGap: space.s3,
  },
  opens: { minHeight: MIN_TARGET },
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
  down: { transform: [{ rotate: "90deg" }] },
  up: { transform: [{ rotate: "-90deg" }] },
});
