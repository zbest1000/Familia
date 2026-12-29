// What the health questions, the checkups and the reminders share. `CareFold` is a `Fold` that
// also has a note, a tag, and something to press beside it while it is closed.

import { motion, space } from "@familia/tokens";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Pressable,
  StyleSheet,
  View,
  type Text as RNText,
} from "react-native";

import { useDrafts } from "../../lib/drafts";
import {
  AskSheet,
  Button,
  colors,
  Icon,
  type Kind,
  KindIcon,
  readFrom,
  Said,
  Tag,
  type TagLook,
  Text,
  useFindable,
  useLargeText,
  useMove,
  usePage,
} from "../../ui";

/** As the arrow of `Fold`. */
const ARROW = "M6 9l6 6 6-6";
/** As long as a fold needs at most to show what is in it, in milliseconds. */
const OPENS = 50;
/** A slow phone has drawn a field by then, so its keyboard is the one that the field asks for. */
const DRAWN = 150;
const FROM_HERE = () => {};

/** Lets the page go to a part. `isDue`: it does so now, without taking the keyboard. */
function useComing(isDue: boolean, label: string, focus: () => void) {
  const name = useId();
  const box = useFindable(name, label, focus);
  const { showField } = usePage();
  const now = useRef({ label, showField });
  now.current = { label, showField };
  useEffect(() => {
    if (!isDue) return undefined;
    const wait = setTimeout(() => now.current.showField(name, now.current.label), OPENS);
    return () => clearTimeout(wait);
  }, [isDue, name]);
  return box;
}

/** One line of a list that opens in place. Put it in `Rows`. Whoever shows it knows if it is open. */
export function CareFold({
  title,
  note,
  tag,
  kind,
  label,
  beside,
  isOpen,
  onOpen,
  comes = false,
  flush = false,
  children,
}: {
  title: string;
  /** What is in it, while it is closed. Never what something sensitive says. */
  note?: string | undefined;
  tag?: { text: string; look: TagLook } | undefined;
  kind?: Kind;
  /** In place of all of the above, for a screen reader. */
  label?: string;
  /** A way in that is shorter, in place of the arrow while it is closed. */
  beside?: ReactNode;
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
  /** Something above it closed at the same time, so the page has to go to it. */
  comes?: boolean;
  /** What is in it are lines like this one, which go to the edges. */
  flush?: boolean;
  children: ReactNode;
}) {
  const isLarge = useLargeText();
  const turn = useMove(isOpen, motion.default.duration);
  const box = useComing(isOpen && comes, title, FROM_HERE);
  const shown = isOpen ? undefined : note;
  const isBeside = !isOpen && beside !== undefined;
  return (
    <View ref={box} collapsable={false}>
      <View style={isBeside && !isLarge ? styles.two : undefined}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label ?? [title, shown, tag?.text].filter(Boolean).join(", ")}
          accessibilityState={{ expanded: isOpen }}
          onPress={() => onOpen(!isOpen)}
          android_ripple={{ color: colors.hairline }}
          style={({ pressed }) => [
            styles.head,
            isBeside && !isLarge && styles.first,
            pressed && styles.pressed,
          ]}
        >
          {kind ? <KindIcon kind={kind} /> : null}
          <View style={styles.words}>
            <View style={[styles.line, isLarge && styles.stacked]}>
              <Text strong style={isLarge ? {} : styles.title}>
                {title}
              </Text>
              {tag ? <Tag {...tag} /> : null}
            </View>
            {shown ? (
              <Text
                variant="bodySmall"
                emphasis="secondary"
                {...(!isLarge && !kind && { numberOfLines: 2 })}
              >
                {shown}
              </Text>
            ) : null}
          </View>
          {isBeside ? null : (
            <Animated.View
              style={{
                transform: [
                  {
                    rotate: turn.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["0deg", "180deg"],
                    }),
                  },
                ],
              }}
            >
              <Icon lines={ARROW} color={colors.textFaint} />
            </Animated.View>
          )}
        </Pressable>
        {isBeside ? <View style={isLarge ? styles.belowHead : styles.beside}>{beside}</View> : null}
      </View>
      {isOpen ? (
        <Animated.View style={[flush ? styles.flush : styles.inside, { opacity: turn }]}>
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Lines in a `CareFold` that is `flush`. */
export function Line({ children }: { children: ReactNode }) {
  return <View style={styles.under}>{children}</View>;
}

/** The title of a form that opens in place. The page goes to it, and a screen reader begins there. */
export function FormTitle({ children }: { children: string }) {
  const heading = useRef<RNText>(null);
  const box = useComing(true, children, () => readFrom(heading));
  return (
    <View ref={box} collapsable={false}>
      <Text ref={heading} variant="h3" accessibilityRole="header">
        {children}
      </Text>
    </View>
  );
}

/** Brings the first question of a form that opens in place into view, by its `name`. */
export function useFirstQuestion(name: string, label: string): void {
  const { showField } = usePage();
  const now = useRef({ name, label, showField });
  useEffect(() => {
    const { current } = now;
    const wait = setTimeout(() => current.showField(current.name, current.label), DRAWN);
    return () => clearTimeout(wait);
  }, []);
}

/** What became of something, where they can see it: what they changed may be in another place now. */
export function SaidHere({ text }: { text: string }) {
  const box = useComing(true, text, FROM_HERE);
  return (
    <View ref={box} collapsable={false}>
      <Said text={text} />
    </View>
  );
}

/** They leave the app: then someone else may hold the phone when it comes back. */
export function useWhenLeft(cover: () => void): void {
  const now = useRef(cover);
  now.current = cover;
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => {
      if (state !== "active") now.current();
    });
    return () => app.remove();
  }, []);
}

/** Whether something was typed in a form, by its name, and is not saved yet. */
export function useHasDraft(): (name: string) => boolean {
  const { all } = useDrafts();
  return (name) => all.get(name)?.values !== undefined;
}

/**
 * Quiet words that ask before they do something that can't be undone. `onYes` fails if it did not
 * work. Then the question stays and says `why`. If nobody knows whether it worked, it offers
 * `again` too.
 */
export function AskQuietly({
  open,
  label,
  title,
  text,
  yes,
  no,
  disabled = false,
  why,
  again,
  onYes,
}: {
  open: string;
  /** More than `open`, for a screen reader. */
  label: string;
  title: string;
  text?: string;
  yes: string;
  no: string;
  disabled?: boolean;
  why: (err: unknown) => string;
  /** Undefined if they know that it didn't work. */
  again?: (err: unknown) => { label: string; onPress: () => void } | undefined;
  onYes: () => Promise<unknown>;
}) {
  const [isOpen, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  async function send() {
    setBusy(true);
    setFailed(null);
    try {
      await onYes();
      if (isHere.current) setOpen(false);
    } catch (err) {
      if (!isHere.current) return;
      setFailed(err);
      AccessibilityInfo.announceForAccessibility(why(err));
    }
    if (isHere.current) setBusy(false);
  }
  const look = failed === null ? undefined : again?.(failed);
  return (
    <>
      <Button
        look="quiet"
        label={open}
        accessibilityLabel={label}
        disabled={disabled}
        onPress={() => {
          setFailed(null);
          setOpen(true);
        }}
      />
      <AskSheet
        {...{ isOpen, title, text, yes, no, busy }}
        problem={failed === null ? null : why(failed)}
        again={
          look && {
            label: look.label,
            onPress: () => {
              setOpen(false);
              look.onPress();
            },
          }
        }
        onYes={() => void send()}
        onNo={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  two: { flexDirection: "row", alignItems: "center" },
  first: { flex: 1 },
  beside: { paddingLeft: space.s2, paddingRight: space.s4 },
  belowHead: { paddingHorizontal: space.s4, paddingBottom: space.s2 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    minHeight: 64,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  pressed: { backgroundColor: colors.soft },
  words: { flex: 1, gap: 2 },
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s3,
    rowGap: space.s1,
  },
  stacked: { flexDirection: "column", alignItems: "flex-start" },
  title: { flexGrow: 1, flexShrink: 1 },
  inside: { gap: space.s4, paddingHorizontal: space.s4, paddingBottom: space.s5 },
  flush: { borderTopWidth: 1, borderTopColor: colors.hairline, backgroundColor: colors.page },
  under: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
});
