import { t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { isNotFound } from "@familia/sdk";
import { motion, space } from "@familia/tokens";
import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useOutbox } from "../../lib/glance/outbox";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import {
  Button,
  Buttons,
  Heading,
  Icon,
  ICONS,
  readFrom,
  Rows,
  Tag,
  Text,
  useLargeText,
  useMove,
} from "../../ui";
import { tagColors } from "../../ui/looks";
import { clockInWords } from "../daily/words";

import { Lines } from "./Lines";
import { Medicine } from "./Medicine";
import { NowLine } from "./NowLine";
import { Said, ToWhatFailed } from "./Said";
import { useSend } from "./use-send";
import { shownIn, zoneHere } from "./words";

import type { DosePage } from "./use-doses";
import type { DayDose, DayMedication, DoseMedication, DoseState } from "@familia/domain";

const STATES = {
  taken: "doses.taken",
  skipped: "doses.skipped",
  not_recorded: "doses.notRecorded",
} as const;

type Listed = DoseMedication & Partial<DayMedication>;

type Props = {
  doses: DayDose[];
  medications: Listed[];
  page: DosePage;
};

/** The doses of one day by their time. With a `clock`, such as "14:05", the sun stands at now. */
export function DoseList({
  doses,
  clock,
  isInFold = false,
  ...shared
}: Props & { clock?: string; isInFold?: boolean }) {
  const byTime = new Map<string, DayDose[]>();
  for (const dose of doses) {
    const time = dose.at.slice(-5);
    byTime.set(time, [...(byTime.get(time) ?? []), dose]);
  }
  const times = [...byTime].sort(([a], [b]) => a.localeCompare(b));
  // The first one that is still to come.
  const next = clock === undefined ? -1 : times.findIndex(([time]) => time > clock);
  const now = clock === undefined ? null : <NowLine clock={clock} />;
  if (isInFold) {
    return (
      <Lines>
        {times.map(([time, some]) => (
          <AtOneTime key={time} doses={some} isInFold {...shared} />
        ))}
      </Lines>
    );
  }
  return (
    <View style={styles.times}>
      {times.map(([time, some], at) => (
        <View key={time} style={styles.times}>
          {at === next ? now : null}
          <AtOneTime doses={some} isInFold={false} {...shared} />
        </View>
      ))}
      {next < 0 ? now : null}
    </View>
  );
}

function AtOneTime({ doses, medications, page, isInFold }: Props & { isInFold: boolean }) {
  const locale = useLocale();
  const [first] = doses;
  const byId = new Map(medications.map((one) => [one.id, one]));
  const rows = doses.map((dose) => {
    const medication = byId.get(dose.medicationId);
    // Several can be taken as needed in one minute.
    const key = `${dose.medicationId} ${dose.at} ${dose.asNeeded ? dose.markId : ""}`;
    return medication ? (
      <Dose key={key} {...{ dose, medication, page, isInFold }} name={`dose:${key}`} />
    ) : null;
  });
  if (!first) return null;
  const time = clockInWords(locale, first.at);
  if (isInFold) {
    return (
      <View style={styles.timeInFold}>
        {/* Quieter than the names below it, because no box holds them together here. */}
        <Text variant="value" emphasis="secondary" accessibilityRole="header">
          {time}
        </Text>
        <View style={styles.inFold}>{rows}</View>
      </View>
    );
  }
  return (
    <View style={styles.time}>
      <Heading level={3}>{time}</Heading>
      <Rows>{rows}</Rows>
    </View>
  );
}

/** One dose, with a tap to mark it. After that it is one line, with a tap to undo it. */
function Dose({
  dose,
  medication,
  name,
  page,
  isInFold,
}: {
  dose: DayDose;
  medication: Listed;
  name: string;
  page: DosePage;
  isInFold: boolean;
}) {
  const locale = useLocale();
  const isLarge = useLargeText();
  const { busy, said, send } = useSend(name, page);
  /** The button that they pressed shows that it works. The others only wait meanwhile. */
  const [pressed, setPressed] = useState<DoseState | "undo" | null>(null);
  const waitsFor = (one: DoseState | "undo") => ({
    busy: busy && pressed === one,
    disabled: busy && pressed !== one,
  });
  const { medicationId, at, asNeeded, state, markId } = dose;
  const shown = shownIn(medication, locale);
  const label = { name: shown.label, time: clockInWords(locale, at) };
  const saved =
    state === "open"
      ? undefined
      : // eslint-disable-next-line security/detect-object-injection -- one of three names
        t("en", asNeeded ? "doses.takenAsNeeded" : STATES[state]);
  const { doses: waiting, marked } = useOutbox();
  const isThis = (one: { at: string; medicationIds: string[] }) =>
    one.at === at && one.medicationIds.includes(medicationId.toLowerCase());
  /**
   * Marked on a watch or with Siri. Nobody should take it for an open one, and it isn't saved. Or it
   * is by now, and this page doesn't know as what until it has loaded again.
   */
  const waits =
    state === "open" || state === "not_recorded"
      ? waiting.some(isThis) || marked.some((one) => one.settled > page.knows && isThis(one))
      : false;
  const words = useRef<View>(null);
  const began = useRef(state);
  useReadAfterTap(words, markId, busy);

  function mark(to: DoseState) {
    setPressed(to);
    void send(
      async () => {
        const mark = { medicationId, dueAt: at, state: to, timeZone: zoneHere() };
        const { id } = await api.markDose(mark);
        page.onSaved({ is: "marked", medicationId, at, state: to, markId: id });
      },
      { done: t("en", `doses.${to}.label`, label) },
    );
  }
  function undo(id: string) {
    setPressed("undo");
    void send(
      async () => {
        await api.undoDoseMark(id).catch((err: unknown) => {
          // Undone already is what they asked for.
          if (!isNotFound(err)) throw err;
        });
        page.onSaved({ is: "undone", markId: id });
      },
      { done: t("en", "state.saved") },
    );
  }

  return (
    <View style={[styles.dose, isInFold ? styles.oneInFold : styles.inRows]}>
      <ToWhatFailed said={said} />
      <Medicine
        ref={words}
        name={shown.name}
        about={shown.about}
        state={waits ? t("en", "widget.waiting") : saved}
      >
        {waits ? (
          <Waiting />
        ) : saved && state !== "open" ? (
          <Mark text={saved} state={state} isNew={state !== began.current} />
        ) : null}
        {markId ? (
          <Button
            look="quiet"
            label={t("en", "action.undo")}
            accessibilityLabel={t("en", "doses.undo.label", label)}
            {...waitsFor("undo")}
            onPress={() => undo(markId)}
            style={isLarge ? styles.undo : styles.undoAtEnd}
          />
        ) : null}
      </Medicine>
      {markId ? null : (
        <Buttons>
          <Button
            label={t("en", "phone.day.took")}
            accessibilityLabel={t("en", "phone.day.took.label", label)}
            {...waitsFor("taken")}
            onPress={() => mark("taken")}
          />
          <Button
            look="second"
            label={t("en", "phone.day.skip")}
            accessibilityLabel={t("en", "phone.day.skip.label", label)}
            {...waitsFor("skipped")}
            onPress={() => mark("skipped")}
          />
        </Buttons>
      )}
      <Said said={said} />
    </View>
  );
}

/** The button that they pressed is gone once it is saved, so a screen reader goes on from the row. */
function useReadAfterTap(row: { current: View | null }, markId: string | null, busy: boolean) {
  const isTheirs = useRef(false);
  const before = useRef(markId);
  if (busy) isTheirs.current = true;
  useEffect(() => {
    if (before.current !== markId && isTheirs.current) readFrom(row);
    before.current = markId;
    if (!busy) isTheirs.current = false;
  }, [row, markId, busy]);
}

/** Without a tick: that is only for what is saved. */
const Waiting = () => (
  <View
    // It is said with the name.
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    style={styles.tag}
  >
    <Tag text={t("en", "widget.waiting")} />
  </View>
);

type MarkProps = { text: string; state: keyof typeof STATES; isNew: boolean };

/** What is saved about a dose. The tick says that it is marked, and the word and color as what. */
function Mark({ text, state, isNew }: MarkProps) {
  const look = state === "taken" ? "done" : "quiet";
  const opacity = useMove(true, motion.default.duration, { arrives: isNew });
  return (
    <Animated.View
      // It is said with the name.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.mark, { opacity }]}
    >
      {state === "not_recorded" ? null : (
        // eslint-disable-next-line security/detect-object-injection -- one of two names
        <Icon grows lines={ICONS.tick} color={tagColors[look].text} size={16} />
      )}
      <View style={styles.tag}>
        <Tag text={text} look={look} />
      </View>
    </Animated.View>
  );
}

/** Where a sensitive one says its name, if there is one: no list here does. */
export function WhichOne({ medications }: { medications: DoseMedication[] }) {
  const go = useGo();
  if (!medications.some(isSensitive)) return null;
  return (
    <Button
      look="quiet"
      label={t("en", "phone.doses.whichOne")}
      onPress={() => go.to(recordRoutes("medications").list, { kind: "medications" })}
    />
  );
}

const styles = StyleSheet.create({
  times: { gap: space.s5 },
  time: { gap: space.s2 },
  timeInFold: { gap: space.s1 },
  inFold: { gap: space.s5 },
  dose: { gap: space.s3 },
  inRows: {
    minHeight: 64,
    justifyContent: "center",
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  // So that "Undo" of one is never where that of the next one is.
  oneInFold: { minHeight: 36 },
  // It can be pressed over 48 dp, but the line is only as high as the tag beside it. So a marked
  // dose begins as close below its time as one that isn't marked.
  // Without `alignSelf` it begins at the top of the line, and hangs 11 dp below the tag.
  // With large text it can stand below the tag, and its words are higher than that: then only its own
  // empty room reaches further, or its thin line would nearly lie on the edge of the card.
  undo: { marginVertical: -space.s2, alignSelf: "center" },
  // Beside the name it ends where the buttons of the other doses end.
  undoAtEnd: { marginVertical: -11, alignSelf: "center", justifyContent: "flex-end" },
  mark: { flexDirection: "row", alignItems: "center", gap: space.s1, maxWidth: "100%" },
  tag: { flexShrink: 1 },
});
