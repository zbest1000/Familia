import { motion, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";

import { Icon, KindIcon, type Kind } from "./Icon";
import { colors, corners, VERY_LARGE } from "./looks";
import { usePage } from "./page";
import { useLargeText, useMove, useSignScale } from "./phone";
import { InRows } from "./Row";

/** Down, and up when it is open. */
const ARROW = "M6 9l6 6 6-6";

/**
 * A title that shows and hides what is below it. Give it `mustOpen` as long as something in it needs them: a draft, a problem or a clash.
 */
export function Fold({
  title,
  summary,
  state,
  kind,
  accessibilityLabel,
  isOpen: isOpenOutside,
  onOpen,
  startsOpen = false,
  mustOpen = false,
  holds,
  children,
}: {
  title: string;
  /**
   * What is in it, in a few words. Never what a sensitive record says. Only while it is closed: once
   * it is open, all of that can be read below.
   */
  summary?: string | undefined;
  /** In its place, for what is not said below, such as "Around now" or how many. It always stays. */
  state?: string | undefined;
  kind?: Kind;
  accessibilityLabel?: string;
  /** To open and close it from outside, together with `onOpen`. */
  isOpen?: boolean;
  onOpen?: (isOpen: boolean) => void;
  startsOpen?: boolean;
  mustOpen?: boolean;
  /** The names of the fields in it. It opens when the page looks for one of them. */
  holds?: readonly string[];
  children: ReactNode;
}) {
  const [isOpenInside, setOpen] = useState(startsOpen || mustOpen);
  const isOpen = isOpenOutside ?? isOpenInside;
  const isInRows = useContext(InRows);
  // In one list as a `Row`, so that both begin at the same place. One with a frame of its own keeps
  // its sides, as a card and a row with a switch do.
  const isVeryLarge = useLargeText(VERY_LARGE);
  const scale = useSignScale();
  const arrow = 24 * (isVeryLarge ? scale : 1);
  const isClose = isInRows && isVeryLarge;
  const { addFold } = usePage();
  const turn = useMove(isOpen, motion.default.duration);

  function open(next: boolean) {
    setOpen(next);
    onOpen?.(next);
  }
  const now = useRef({ open, holds });
  now.current = { open, holds };
  useEffect(() => {
    if (mustOpen) now.current.open(true);
  }, [mustOpen]);
  useEffect(
    () =>
      addFold((name) => {
        const isHere = now.current.holds?.includes(name) ?? false;
        if (isHere) now.current.open(true);
        return isHere;
      }),
    [addFold],
  );

  const says = state ?? (isOpen ? undefined : summary);
  return (
    <View style={isInRows ? undefined : styles.frame}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          accessibilityLabel ?? [title, state ?? summary].filter(Boolean).join(", ")
        }
        accessibilityState={{ expanded: isOpen }}
        onPress={() => open(!isOpen)}
        android_ripple={{ color: colors.hairline }}
        style={({ pressed }) => [
          styles.head,
          isClose && styles.close,
          !isOpen && !isInRows && styles.closed,
          pressed && styles.pressed,
        ]}
      >
        {kind ? <KindIcon kind={kind} size={isVeryLarge ? 36 : 44} /> : null}
        <View style={styles.words}>
          <Text strong style={styles.title}>
            {title}
          </Text>
          {says ? (
            <Text variant="bodySmall" emphasis="secondary" style={styles.summary}>
              {says}
            </Text>
          ) : null}
        </View>
        <Animated.View
          style={{
            // Most of it is empty.
            marginHorizontal: isVeryLarge ? -arrow / 6 : 0,
            transform: [
              { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) },
            ],
          }}
        >
          <Icon lines={ARROW} color={colors.textFaint} size={arrow} />
        </Animated.View>
      </Pressable>
      {isOpen ? (
        <Animated.View style={[styles.inside, isClose && styles.insideClose, { opacity: turn }]}>
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: corners.card,
    backgroundColor: colors.page,
    overflow: "hidden",
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    minHeight: 64,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  close: { gap: space.s2, paddingHorizontal: space.s3 },
  insideClose: { paddingHorizontal: space.s3 },
  closed: { backgroundColor: colors.soft },
  pressed: { backgroundColor: colors.waiting },
  words: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s3,
  },
  // Neither is squeezed: a long summary goes below.
  title: { flexGrow: 1, maxWidth: "100%" },
  summary: { maxWidth: "100%" },
  inside: { gap: space.s4, paddingHorizontal: space.s4, paddingBottom: space.s4 },
});
