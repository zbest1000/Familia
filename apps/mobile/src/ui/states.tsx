// What a screen shows while it loads, when that failed, when there is nothing, and when something
// was saved.

import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Card, InCard, Text } from "@familia/ui-mobile";
import { useContext, useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "./Button";
import { Icon, ICONS, KindIcon, type Kind } from "./Icon";
import { colors, corners, looks } from "./looks";
import { useIsAlone } from "./page";
import { Tag, type TagLook } from "./Tag";

import type { Loaded } from "../lib/use-load";

/** Most answers are there before that, in milliseconds. Then nothing flashes. */
const SOON = 300;

/**
 * Nothing at first, and then still, gray shapes as high as what comes: a list, or a `number` with
 * its chart. They don't move.
 */
export function Loading({ as = "list" }: { as?: "list" | "number" }) {
  const [isSlow, setSlow] = useState(false);
  // As while the app starts, when no page is there yet.
  const { top } = useSafeAreaInsets();
  const room = useIsAlone() && { padding: space.s4, paddingTop: top + space.s4 };
  useEffect(() => {
    const wait = setTimeout(() => {
      setSlow(true);
      AccessibilityInfo.announceForAccessibility(t("en", "phone.ui.loading"));
    }, SOON);
    return () => clearTimeout(wait);
  }, []);
  if (!isSlow) return <View style={[styles.wait, room]} />;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("en", "phone.ui.loading")}
      accessibilityState={{ busy: true }}
      style={[styles.wait, room]}
    >
      <View style={[styles.shape, as === "number" ? styles.numberShape : styles.headShape]} />
      {as === "number" ? (
        <View style={[styles.shape, styles.chartShape]} />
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
 * When there is nothing, and we know that. `children` is what they can do, such as a button. With
 * a `kind` it is for a whole page. Inside of a part it is only the sentence.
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
  return (
    <View style={styles.empty}>
      {kind ? <KindIcon kind={kind} size={64} /> : null}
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
  if (data === null && !failed) return <>{loading}</>;
  return (
    <>
      {failed ? <LoadFailed message={failed} onRetry={() => void reload()} /> : null}
      {data !== null && (failed || isOld) ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "phone.ui.maybeOld")}
        </Text>
      ) : null}
      {data === null ? null : children(data)}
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

/** What went wrong with a whole form, near its button. Nothing if there is no text. */
export function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <View accessibilityRole="alert">
      <Text style={looks.problem}>{text}</Text>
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
 * What became of something, which is read aloud once. Never the only place for something that they
 * must know.
 */
export function Said({ text }: { text: string | null }) {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
  return text ? <Text strong>{text}</Text> : null;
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
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wait: { minHeight: 120, gap: space.s3 },
  shape: { backgroundColor: colors.waiting, borderRadius: corners.answer },
  headShape: { height: 24, width: "45%" },
  rowShape: { height: 64, borderRadius: corners.card },
  numberShape: { height: 42, width: "35%" },
  chartShape: { height: 200, borderRadius: corners.card },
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
