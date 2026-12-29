import { motion, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type HostInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Heading } from "./Heading";
import { KindIcon, type Kind } from "./Icon";
import { colors, MOST_WIDE } from "./looks";
import { Around, PageContext, readFrom, usePage, type Findable } from "./page";
import { useKeyboard, useLargeText, useMove, useReduceMotion } from "./phone";

/** How far below the header a field stands that the page goes to. */
const ABOVE_FIELD = space.s6;
/** How long a fold needs at most to show what is in it, in milliseconds. */
const OPENS = 50;

type Props = {
  /** What is around it: `tab` has the five places below it, and `alone` has nothing. */
  is?: "opened" | "tab" | "alone";
  title?: string;
  /**
   * `page` has the title of the page. `compact` is for forms, with the first question close below.
   * `own`: the page writes its own `Heading` of level 1, for one record or one day. `none`: it
   * has none, as Home.
   */
  head?: "page" | "compact" | "own" | "none";
  /** With `head="page"`: the icon above the title. */
  kind?: Kind | undefined;
  intro?: string | undefined;
  /** One thing at the right end of the title, such as `Add`. Give it before the list is there. */
  action?: ReactNode;
  /** Stays below what scrolls, and above the keyboard: `SaveFoot`, or something in a `Foot`. */
  foot?: ReactNode;
  /** When it changes, the page is another one: it begins at the top, and is read from its title. */
  resetOn?: string | number;
  /** Pulling the page down loads again: `useLoad().refresh`. */
  refresh?: (() => Promise<unknown>) | undefined;
  /** What is in it are the parts of a page, which stand further from each other. */
  parts?: boolean;
  /** Narrow sides, for the calendar. */
  narrow?: boolean;
  /** Goes over the whole width, up to the top edge, below the clock of the phone. */
  top?: ReactNode;
  /** With a `top`: the color behind the clock, once what is there would be hard to read. */
  clockGround?: string | undefined;
  /** How far it has moved up. */
  onScroll?: (scrolled: number) => void;
  children: ReactNode;
};

/**
 * The frame of every screen: it scrolls, keeps clear of the notch, the bars of the phone and
 * the keyboard, and has the same margins everywhere.
 *
 * The title is the one that is given here, or the one of the route, if the navigator says it.
 */
export function Screen({
  is = "opened",
  title,
  head = "page",
  kind,
  intro,
  action,
  foot,
  resetOn,
  refresh,
  parts = false,
  narrow = false,
  top,
  clockGround,
  onScroll,
  children,
}: Props) {
  const frame = useRef<View>(null);
  const scroll = useRef<ScrollView>(null);
  const all = useRef<View>(null);
  const [above, setAbove] = useState(0);
  const [hasFoot, setFoot] = useState(false);
  const insets = useSafeAreaInsets();
  const around = useContext(Around);
  const page = usePageParts(scroll, all, setFoot);
  useReset(resetOn, scroll, page.title);

  const hasTitle = head === "page" || head === "compact";
  const named = hasTitle ? (title ?? around.title) : undefined;
  const watch = useTitleGone(hasTitle && named !== undefined);
  // Around what scrolls, not on it: that would move through its own padding, behind the clock.
  const room = {
    paddingTop: is === "opened" || top ? 0 : insets.top,
    paddingLeft: insets.left,
    paddingRight: insets.right,
  };
  const paddingBottom = roomBelow(is, hasFoot, insets.bottom, around.roomBelow);

  // The keyboard is measured from the top of the phone, but the frame from the bar above it.
  const measure = () => frame.current?.measureInWindow((_x, y) => setAbove(Math.max(0, y || 0)));

  return (
    <PageContext value={page.value}>
      <View ref={frame} onLayout={measure} style={[styles.frame, room]}>
        {/* An app of today reaches under the keyboard on Android too, so it makes room on both.
          Where the phone has made room already, there is nothing left to add. */}
        <KeyboardAvoidingView
          behavior="padding"
          keyboardVerticalOffset={above}
          style={styles.frame}
        >
          <ScrollView
            ref={scroll}
            // A button works at once while the keyboard is there.
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            contentContainerStyle={[styles.content, { paddingBottom }]}
            onScroll={({ nativeEvent }) => {
              watch.onScroll(nativeEvent.contentOffset.y);
              onScroll?.(nativeEvent.contentOffset.y);
            }}
            scrollEventThrottle={16}
            {...(refresh && { refreshControl: <Pull refresh={refresh} /> })}
          >
            <View ref={all} collapsable={false} style={styles.all}>
              {top}
              <View style={[styles.body, narrow && styles.narrow]}>
                <Head
                  title={named}
                  kind={head === "page" ? (kind ?? around.kind) : undefined}
                  isCompact={head === "compact"}
                  isNarrow={narrow}
                  onBottom={watch.onBottom}
                  {...{ intro, action }}
                />
                <View
                  style={[
                    styles.children,
                    head === "compact" && styles.questions,
                    parts && styles.parts,
                  ]}
                >
                  {children}
                </View>
              </View>
            </View>
          </ScrollView>
          {foot}
        </KeyboardAvoidingView>
        {top ? null : <UnderHeader isThere={watch.isUnder} top={room.paddingTop} />}
        {clockGround ? (
          <View
            pointerEvents="none"
            style={[styles.clock, { height: insets.top, backgroundColor: clockGround }]}
          />
        ) : null}
      </View>
    </PageContext>
  );
}

/** The line below the header, or below the clock, once something of the page is under it. */
function UnderHeader({ isThere, top }: { isThere: boolean; top: number }) {
  const opacity = useMove(isThere, motion.default.duration);
  return <Animated.View pointerEvents="none" style={[styles.under, { top, opacity }]} />;
}

function roomBelow(is: Props["is"], hasFoot: boolean, edge: number, bar = 0): number {
  // The bar with the five places floats over the page, and says itself how much it takes.
  if (is === "tab") return bar > 0 ? bar + space.s6 : space.s7;
  return space.s7 + (hasFoot ? 0 : edge);
}

function Head({
  title,
  kind,
  intro,
  action,
  isCompact,
  isNarrow,
  onBottom,
}: Pick<Props, "title" | "kind" | "intro" | "action"> & {
  isCompact: boolean;
  isNarrow: boolean;
  onBottom: (bottom: number) => void;
}) {
  const isLarge = useLargeText();
  if (!title && !intro && !action) return null;
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => onBottom(layout.y + layout.height)}
      style={[styles.head, isCompact && styles.compact, isNarrow && styles.headOfNarrow]}
    >
      {kind ? <KindIcon kind={kind} /> : null}
      <View style={styles.line}>
        <View style={[styles.title, isLarge && styles.wholeLine]}>
          {title ? <Heading level={1}>{title}</Heading> : null}
        </View>
        {action}
      </View>
      {intro ? <Text emphasis="secondary">{intro}</Text> : null}
    </View>
  );
}

/** Shows that it loads, until it has. What is there stays meanwhile. */
function Pull({ refresh, ...rest }: { refresh: () => Promise<unknown> }) {
  const [isLoading, setLoading] = useState(false);
  return (
    <RefreshControl
      // The list of iPhones and Android puts its own props on it.
      {...rest}
      refreshing={isLoading}
      tintColor={colors.text}
      colors={[colors.text]}
      onRefresh={() => {
        setLoading(true);
        void refresh().finally(() => setLoading(false));
      }}
    />
  );
}

/** Whether the page has moved, and tells the navigator once its title is no longer seen or is again. */
function useTitleGone(hasTitle: boolean) {
  const { onUnderHeader } = useContext(Around);
  const bottom = useRef(0);
  const isGone = useRef(false);
  const [isUnder, setUnder] = useState(false);
  // The header outlives a page that begins anew with another `key`, and one that loses its title.
  useEffect(
    () => () => {
      if (!isGone.current) return;
      isGone.current = false;
      onUnderHeader?.(false);
    },
    [hasTitle, onUnderHeader],
  );
  return {
    isUnder,
    onBottom: (y: number) => {
      bottom.current = y;
    },
    onScroll: (scrolled: number) => {
      setUnder(scrolled > 0);
      if (!hasTitle) return;
      const is = scrolled > bottom.current;
      if (is === isGone.current) return;
      isGone.current = is;
      onUnderHeader?.(is);
    },
  };
}

function useReset(
  resetOn: Props["resetOn"],
  scroll: RefObject<ScrollView | null>,
  title: RefObject<RefObject<HostInstance | null> | null>,
) {
  const before = useRef(resetOn);
  useEffect(() => {
    if (before.current === resetOn) return;
    before.current = resetOn;
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (title.current) readFrom(title.current);
  }, [resetOn, scroll, title]);
}

/** Lets the fields, the folds, the title and the foot of a page find each other. */
function usePageParts(
  scroll: RefObject<ScrollView | null>,
  all: RefObject<View | null>,
  setFoot: (isThere: boolean) => void,
) {
  const isStill = useReduceMotion();
  const fields = useRef(new Map<string, Findable>());
  const folds = useRef(new Set<(name: string) => boolean>());
  const title = useRef<RefObject<HostInstance | null>>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(waiting.current), []);

  const goTo = useCallback(
    ({ box, focus }: Findable) => {
      if (!box.current || !all.current) return focus();
      box.current.measureLayout(
        all.current,
        (_x, y) => {
          scroll.current?.scrollTo({ y: Math.max(0, y - ABOVE_FIELD), animated: !isStill });
          focus();
        },
        // Then it is at least there to type in.
        focus,
      );
    },
    [all, isStill, scroll],
  );

  const value = useMemo(
    () => ({
      addField: (name: string, field: Findable) => {
        fields.current.set(name, field);
        return () => {
          if (fields.current.get(name) === field) fields.current.delete(name);
        };
      },
      addFold: (open: (name: string) => boolean) => {
        folds.current.add(open);
        return () => void folds.current.delete(open);
      },
      focusField: (name: string) => fields.current.get(name)?.focus(),
      showField: (name: string, otherwise: string) => {
        clearTimeout(waiting.current);
        const field = fields.current.get(name);
        if (field) return goTo(field);
        const isInFold = [...folds.current].map((open) => open(name)).includes(true);
        const say = () => AccessibilityInfo.announceForAccessibility(otherwise);
        if (!isInFold) return say();
        // It is there as soon as the fold has drawn it.
        waiting.current = setTimeout(() => {
          const opened = fields.current.get(name);
          if (opened) goTo(opened);
          else say();
        }, OPENS);
      },
      labelOf: (name: string) => fields.current.get(name)?.label,
      setTitle: (heading: RefObject<HostInstance | null>) => {
        title.current = heading;
        return () => {
          if (title.current === heading) title.current = null;
        };
      },
      setFoot,
    }),
    [goTo, setFoot],
  );
  return { value, title };
}
/**
 * What stays at the lower edge of a page: see `foot` of `Screen`. It is only there while something
 * is in it, so a part that has nothing to say gives null and no `Foot`.
 */
export function Foot({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const isTyping = useKeyboard();
  const { setFoot } = usePage();
  useEffect(() => {
    setFoot(true);
    return () => setFoot(false);
  }, [setFoot]);
  // The keyboard covers the lower edge of the phone, so there is nothing to keep clear of.
  return (
    <View style={[styles.foot, { paddingBottom: space.s3 + (isTyping ? 0 : bottom) }]}>
      <View style={styles.footIn}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.page },
  content: { flexGrow: 1 },
  all: { flexGrow: 1 },
  body: {
    flexGrow: 1,
    width: "100%",
    maxWidth: MOST_WIDE,
    alignSelf: "center",
    padding: space.s4,
  },
  narrow: { paddingHorizontal: space.s2 },
  headOfNarrow: { paddingHorizontal: space.s2 },
  children: { flexGrow: 1, gap: space.s4 },
  // Further from the next question than from its own answer.
  questions: { gap: space.s6 },
  parts: { gap: space.s7 },
  head: { gap: space.s2, marginBottom: space.s5 },
  compact: { marginBottom: space.s3 },
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s3,
    rowGap: space.s2,
  },
  // The button at the end goes below the title if both are long.
  title: { flexGrow: 1, flexShrink: 1, flexBasis: "50%" },
  // With large text it always does, so that no long word is broken.
  wholeLine: { flexBasis: "100%" },
  under: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.hairline,
  },
  clock: { position: "absolute", top: 0, left: 0, right: 0 },
  foot: {
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    backgroundColor: colors.page,
    paddingTop: space.s3,
    paddingHorizontal: space.s4,
  },
  footIn: {
    width: "100%",
    maxWidth: MOST_WIDE - 2 * space.s4,
    alignSelf: "center",
    gap: space.s2,
  },
});
