// What a screen shows while it loads, when that failed, when there is nothing, and when something
// was saved.

import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Card, InCard, Text } from "@familia/ui-mobile";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "./Button";
import { Signed } from "./field-parts";
import { Icon, ICONS, KindIcon, type Kind } from "./Icon";
import { colors, corners, tagColors } from "./looks";
import { useIsAlone, usePage } from "./page";
import { useLargeText } from "./phone";
import { Tag, type TagLook } from "./Tag";

import type { Loaded } from "../lib/use-load";

/** Most answers are there before that, in milliseconds. Then nothing flashes. */
export const SOON = 300;

/**
 * Nothing at first, and then still, gray shapes as high as what comes: a list, or a `number` with
 * its chart, `cells` two beside each other, or `lines` with a button below. `bare`: without the
 * shape of a title above, where that is there already. They don't move.
 */
export function Loading({
  as = "list",
  bare = false,
}: {
  as?: "list" | "number" | "cells" | "lines";
  bare?: boolean;
}) {
  const [isSlow, setSlow] = useState(false);
  const isLarge = useLargeText();
  // As while the app starts, when no page is there yet.
  const { top } = useSafeAreaInsets();
  const room = useIsAlone() && { padding: space.s4, paddingTop: top + space.s4 };
  useEffect(() => {
    const wait = setTimeout(() => {
      setSlow(true);
      // The lines are one part of a page of which the others say it.
      if (as !== "lines") AccessibilityInfo.announceForAccessibility(t("en", "phone.ui.loading"));
    }, SOON);
    return () => clearTimeout(wait);
  }, [as]);
  // As high as what comes, or the page would jump under their thumb.
  const high =
    as === "lines"
      ? styles.asLines
      : as === "cells"
        ? styles.asCells
        : as === "number" && styles.asNumber;
  if (!isSlow) return <View style={[styles.wait, high, room]} />;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("en", "phone.ui.loading")}
      accessibilityState={{ busy: true }}
      style={[styles.wait, high, room]}
    >
      {bare || as === "number" ? null : <View style={[styles.shape, styles.headShape]} />}
      {as === "number" ? (
        <>
          {/* What it is, the number, and its day. */}
          <View style={styles.leadShapes}>
            <View style={[styles.shape, styles.aboutShape]} />
            <View style={[styles.shape, styles.numberShape]} />
            <View style={[styles.shape, styles.aboutShape]} />
          </View>
          <View style={[styles.shape, styles.unitShape]} />
          <View style={[styles.shape, isLarge ? styles.largeChartShape : styles.chartShape]} />
          <View style={[styles.shape, styles.daysShape]} />
        </>
      ) : as === "cells" && !isLarge ? (
        [0, 1, 2].map((line) => (
          <View key={line} style={styles.cells}>
            <View style={[styles.shape, styles.cellShape]} />
            <View style={[styles.shape, styles.cellShape]} />
          </View>
        ))
      ) : as === "lines" ? (
        <>
          {[0, 1, 2, 3].map((line) => (
            <View key={line} style={[styles.shape, styles.lineShape]} />
          ))}
          <View style={[styles.shape, styles.buttonShape]} />
        </>
      ) : (
        [0, 1, 2].map((row) => <View key={row} style={[styles.shape, styles.rowShape]} />)
      )}
    </View>
  );
}

/** In place of what could not be loaded, so that it can't look as if there is nothing. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  const isInCard = useContext(InCard);
  return (
    <View style={[styles.failed, !isInCard && styles.block]}>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.why}>
        <Icon lines={ICONS.noConnection} color={colors.textSoft} />
        <Text style={styles.whyWords}>{message}</Text>
      </View>
      <Button look="second" label={t("en", "page.tryAgain")} onPress={onRetry} />
    </View>
  );
}

/**
 * What is there stays, but the last time that we asked, nobody knew. So it may be old, and this says
 * why, on one quiet line above it. `failed` is there if they asked for it themselves.
 */
export function MaybeOld({
  failed = null,
  says,
  onRetry,
}: {
  failed?: string | null;
  /** In place of that, for a small part of a page that is not there at all, such as how many. */
  says?: string;
  onRetry: () => void;
}) {
  const old = says ?? t("en", "phone.ui.maybeOld");
  return (
    <View style={styles.old}>
      <View
        accessible
        {...(failed && { accessibilityRole: "alert", accessibilityLiveRegion: "polite" })}
        style={styles.oldWords}
      >
        <Signed
          variant="bodySmall"
          lines={ICONS.noConnection}
          text={failed ? `${failed} ${old}` : old}
        />
      </View>
      <Button
        look="quiet"
        label={t("en", "page.tryAgain")}
        onPress={onRetry}
        style={styles.center}
      />
    </View>
  );
}

/**
 * For something that is loaded anew each time that they come, such as a card on Home: while it is,
 * its place stays empty and as high as it was, so that nothing below it jumps. `last` is a ref of
 * whoever stays there. Without `children` there is nothing, and no place is kept the next time.
 */
export function KeepsPlace({
  last,
  isLoading,
  children,
}: {
  last: RefObject<number>;
  isLoading: boolean;
  children: ReactNode;
}) {
  const isThere = Boolean(children);
  useEffect(() => {
    if (!isLoading && !isThere) last.current = 0;
  }, [isLoading, isThere, last]);
  if (isLoading) return last.current > 0 ? <View style={{ height: last.current }} /> : null;
  if (!isThere) return null;
  return (
    <View
      onLayout={({ nativeEvent }) => {
        last.current = nativeEvent.layout.height;
      }}
    >
      {children}
    </View>
  );
}

/**
 * When there is nothing, and we know that. `children` is what they can do, such as a button. With
 * a `kind` it is for a whole page. Inside of a part it is only the sentence. If the head of the page
 * shows the same icon already, it isn't there twice, and neither is its "+ Add" beside a button here.
 */
export function Empty({
  text,
  kind,
  children,
}: {
  text: string;
  kind?: Kind | undefined;
  children?: ReactNode;
}) {
  const { kind: kindOfPage, setOffers } = usePage();
  const offers = Boolean(kind && children);
  useLayoutEffect(() => {
    if (!offers) return undefined;
    setOffers(true);
    return () => setOffers(false);
  }, [offers, setOffers]);
  return (
    <View style={styles.empty}>
      {kind && kind !== kindOfPage ? <KindIcon kind={kind} size={64} /> : null}
      <Text emphasis={kind ? "primary" : "secondary"}>{text}</Text>
      {children}
    </View>
  );
}

/**
 * One of the first two, or what was loaded: `<WhenLoaded of={useLoad(...)}>{(data) => …}`. What
 * is there stays below if it can't be loaded again, and then it says that it may be old.
 */
export function WhenLoaded<T>({
  of: { data, failed, reload, isOld = false },
  loading = <Loading />,
  children,
}: {
  of: Pick<Loaded<T>, "data" | "failed" | "reload"> & { isOld?: boolean };
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  const again = () => void reload();
  if (data === null) {
    return failed ? <LoadFailed message={failed} onRetry={again} /> : <>{loading}</>;
  }
  return (
    <>
      {failed || isOld ? <MaybeOld failed={failed} onRetry={again} /> : null}
      {children(data)}
    </>
  );
}

/** Something that they should know, on a quiet ground: no problem, and nothing that just happened. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <Card tone="soft" style={styles.note}>
      {children}
    </Card>
  );
}

/**
 * What went wrong with a whole form, near its button. Nothing if there is no text. Only a mistake or
 * a clear no is red. `isUnsure`: nobody knows whether it worked. `isOffline`: no answer came.
 */
export function Problem({
  text,
  isUnsure = false,
  isOffline = false,
}: {
  text: string | null;
  isUnsure?: boolean;
  isOffline?: boolean;
}) {
  if (!text) return null;
  const isWrong = !isUnsure && !isOffline;
  return (
    <View accessible accessibilityRole="alert">
      <Signed
        lines={isOffline ? ICONS.noConnection : ICONS.wrong}
        color={isWrong ? colors.alarm : colors.text}
        text={text}
      />
    </View>
  );
}

/** The quiet page after a form, with what they may do next in it. */
export function Saved({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <KindIcon kind="done" size={64} />
      <Text variant="h2" accessibilityRole="header">
        {text}
      </Text>
      {children}
    </View>
  );
}

/**
 * That something was done, which is read aloud once: "Saved." It looks the same everywhere, and stands
 * where they pressed. Never the only place for something that they must know, and never for what went
 * wrong: that is a `Problem`.
 */
export function Said({ text }: { text: string | null }) {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  if (!text) return null;
  return (
    <View accessible style={styles.said}>
      <Signed strong lines={ICONS.tick} color={tagColors.done.text} text={text} />
    </View>
  );
}

/**
 * Something that is done with, on one line: what became of it, and how to change that. Such as a
 * dose that was taken, in place of its buttons.
 */
export function SettledLine({
  text,
  tag,
  children,
}: {
  text?: string | undefined;
  tag: { text: string; look?: TagLook };
  /** A `quiet` button, such as "Undo". */
  children?: ReactNode;
}) {
  return (
    <View style={styles.settled}>
      <View>
        <Tag {...tag} />
      </View>
      {text ? (
        <Text variant="bodySmall" emphasis="secondary" style={styles.settledWords}>
          {text}
        </Text>
      ) : (
        <View style={styles.settledWords} />
      )}
      {/* A button begins at the top of its line by itself. Here it stands beside the middle. */}
      {children ? <View>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wait: { minHeight: 120, gap: space.s3 },
  shape: { backgroundColor: colors.waiting, borderRadius: corners.answer },
  headShape: { height: 24, width: "45%" },
  rowShape: { height: 64, borderRadius: corners.card },
  numberShape: { height: 42, width: "35%" },
  // The lines around it are 24 high, with a little less gray than that.
  leadShapes: { gap: space.s2, paddingVertical: 2, marginBottom: space.s2 },
  aboutShape: { height: 20, width: "30%" },
  // One line with the unit, and the button at its end.
  unitShape: { height: 20, width: "45%", marginVertical: 14 },
  chartShape: { height: 200, borderRadius: corners.card },
  largeChartShape: { height: 240, borderRadius: corners.card },
  daysShape: { height: 16, width: "100%", marginTop: -space.s1 },
  asNumber: { minHeight: 414 },
  asLines: { minHeight: 264, gap: 0, marginTop: -space.s2 },
  asCells: { minHeight: 393 },
  // With the room around it, as high as one time of the day.
  lineShape: { height: 24, marginVertical: space.s3 },
  buttonShape: { height: 48, width: 220, marginTop: space.s3, borderRadius: corners.pill },
  cells: { flexDirection: "row", gap: space.s3 },
  // As high as a `Cell` with its icon, its name and how many.
  cellShape: { flex: 1, height: 123, borderRadius: corners.card },
  // The button goes below the words only if both don't fit.
  old: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.s4 },
  oldWords: { flexShrink: 1, maxWidth: "100%" },
  center: { alignSelf: "center" },
  said: {
    alignSelf: "flex-start",
    // Else a long one is as wide as its words in one line, and runs off the phone.
    maxWidth: "100%",
    paddingVertical: space.s2,
    paddingHorizontal: space.s3,
    borderRadius: corners.answer,
    backgroundColor: tagColors.done.ground,
  },
  failed: { gap: space.s3 },
  block: { padding: space.s4, borderRadius: corners.card, backgroundColor: colors.soft },
  note: { gap: space.s3 },
  why: { flexDirection: "row", gap: space.s3 },
  whyWords: { flexShrink: 1 },
  empty: { gap: space.s4 },
  settled: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s3,
    minHeight: 48,
  },
  settledWords: { flexGrow: 1, flexShrink: 1 },
});
