import { motion, space } from "@familia/tokens";
import { LETTERS, Text } from "@familia/ui-mobile";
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
  TextInput,
  View,
  type HostInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Fade } from "./Fade";
import { Heading } from "./Heading";
import { KindIcon, type Kind } from "./Icon";
import { colors, MOST_WIDE } from "./looks";
import { Around, PageContext, readFrom, usePage, type Findable, type PageParts } from "./page";
import { useClockFade, useKeyboard, useMove, useReduceMotion } from "./phone";
import { Said } from "./states";
import { TitleLine } from "./TitleLine";

import type { ClockGround } from "./Sky";

/**
 * How far below the header a field stands that the page goes to. No more than there is between two
 * parts of a page, or a piece of the one above would be seen.
 */
const ABOVE_FIELD = space.s3;
/** And how far above the foot or the keyboard, the field where they type. */
const BELOW_FIELD = space.s2;
/**
 * How long a page still follows what it goes to, in milliseconds: the keyboard comes, the foot gets
 * another height, or a question is drawn. Before that, there may be no room to scroll that far.
 */
const FOLLOWS = 1500;
/** How long a fold needs at most to show what is in it, in milliseconds. */
const OPENS = 50;

type Props = {
  /** What is around it: `tab` has the five places below it, and `alone` has nothing. */
  is?: "opened" | "tab" | "alone";
  /**
   * What the page is called. Once its title has moved under the header, the header says the same.
   * With `head="own"` only the header says it, such as the day or the name of a plan: **never the
   * name of a sensitive record**. Without it, the header says the title of the route.
   */
  title?: string | undefined;
  /**
   * `page` has the title of the page. `compact` is for forms, with the first question close below.
   * `own`: the page writes its own `Heading` of level 1, for one record or one day. `none`: it
   * has none, as Home.
   */
  head?: "page" | "compact" | "own" | "none";
  /** With `head="page"`: the icon above the title. */
  kind?: Kind | undefined;
  intro?: string | undefined;
  /** What they must know before they do anything here, below the intro and stronger than it. */
  mustKnow?: string | undefined;
  /**
   * One thing at the right end of the title, such as `Add`. Give it before the list is there. While
   * an `Empty` of the page has a button, it is not shown.
   */
  action?: ReactNode;
  /**
   * What was just done here, for the one line at the top of the page. It takes the place of what was
   * done on the page before (`sayNext`), and so does null, which says nothing. Undefined leaves it.
   */
  said?: string | null | undefined;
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
  /** With a `top`: what is behind the clock, once what is there would be hard to read: `clockOver`. */
  clockGround?: ClockGround | undefined;
  /** How far it has moved up. */
  onScroll?: (scrolled: number) => void;
  children: ReactNode;
};

/**
 * The frame of every screen: it scrolls, keeps clear of the notch, the bars of the phone and
 * the keyboard, and has the same margins everywhere.
 *
 * The title is the one that is given here, or the one of the route, if the navigator says it.
 *
 * What the page goes to by itself, see `showField` and `IntoView`, stands below the header with all
 * of its words, and never half of the title above it.
 */
export function Screen({
  is = "opened",
  title,
  head = "page",
  kind,
  intro,
  mustKnow,
  action,
  said: ofHere,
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
  const [offers, setOffers] = useState(false);
  const insets = useSafeAreaInsets();
  const fades = useClockFade();
  const around = useContext(Around);
  // What goes up to the top edge moves behind the clock. An opened page is below its header.
  const clock = top && is !== "opened" ? insets.top : 0;
  const kindInHead = head === "page" ? (kind ?? around.kind) : undefined;
  const page = usePageParts(scroll, all, { setFoot, setOffers }, clock, kindInHead);
  useReset(resetOn, scroll, page.title);
  const said = (ofHere === undefined ? around.said : ofHere) ?? null;
  // It stands at the top, and they may have been further down in the list.
  useEffect(() => {
    if (said) scroll.current?.scrollTo({ y: 0, animated: false });
  }, [said]);

  const hasTitle = head === "page" || head === "compact";
  const named = title ?? around.title;
  const watch = useTitleGone(head === "none" ? undefined : named, page.places);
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
            onLayout={({ nativeEvent }) => page.onSeen(nativeEvent.layout.height)}
            onContentSizeChange={page.onGrown}
            onScrollBeginDrag={page.onTheirs}
            onScroll={({ nativeEvent }) => {
              page.onMoved(nativeEvent.contentOffset.y);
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
                  title={hasTitle ? named : undefined}
                  kind={kindInHead}
                  isCompact={head === "compact"}
                  isNarrow={narrow}
                  onBottom={page.onHead}
                  intro={intro}
                  mustKnow={mustKnow}
                  action={offers ? undefined : action}
                />
                <View
                  style={[
                    styles.children,
                    head === "compact" && styles.questions,
                    parts && styles.parts,
                  ]}
                >
                  {said ? <Said text={said} /> : null}
                  {children}
                </View>
              </View>
            </View>
          </ScrollView>
          {foot}
        </KeyboardAvoidingView>
        {/* Under the clock on the sky there is no edge. */}
        {top && is !== "opened" ? null : (
          <UnderHeader isThere={watch.isUnder} top={room.paddingTop} />
        )}
        {/* What moves up fades out below the clock, or its letters would touch those of the clock. */}
        {clockGround ? (
          <Fade
            edge="top"
            solid={insets.top}
            fades={clockGround.fades ? fades : 0}
            color={clockGround.color}
          />
        ) : null}
        {/* The same at the lower edge, where the phone has its line for going back. The bar with the
          five places has its own, and a foot covers it. */}
        {is !== "tab" && !hasFoot && insets.bottom > 0 ? (
          <Fade edge="bottom" solid={insets.bottom} fades={space.s4} />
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
  mustKnow,
  action,
  isCompact,
  isNarrow,
  onBottom,
}: Pick<Props, "title" | "kind" | "intro" | "mustKnow" | "action"> & {
  isCompact: boolean;
  isNarrow: boolean;
  onBottom: (bottom: number) => void;
}) {
  if (!title && !intro && !mustKnow && !action) return null;
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => onBottom(layout.y + layout.height)}
      style={[
        styles.head,
        isCompact && !intro && !mustKnow && styles.compact,
        isNarrow && styles.headOfNarrow,
      ]}
    >
      {kind ? <KindIcon kind={kind} /> : null}
      <TitleLine title={title ? <Heading level={1}>{title}</Heading> : null} action={action} />
      {intro ? <Text emphasis="secondary">{intro}</Text> : null}
      {mustKnow ? <Text strong>{mustKnow}</Text> : null}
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

/** Where the title is, and the whole head with it, from the top of the page. */
type Places = {
  title: { top: number; bottom: number } | null;
  /** Where the head ends. 0: `Screen` drew none. */
  headEnds: number;
};

/**
 * Whether the page has moved, and tells the navigator what its header says as soon as half of the
 * first line of the title is under it. Without `name` it says nothing.
 */
function useTitleGone(name: string | undefined, places: RefObject<Places>) {
  const { onUnderHeader } = useContext(Around);
  const said = useRef<string | null>(null);
  const scrolled = useRef(0);
  const [isUnder, setUnder] = useState(false);
  const look = useCallback(() => {
    const { title } = places.current;
    const isGone = title !== null && scrolled.current > title.top + LETTERS.h1.lineHeight / 2;
    const says = isGone && name ? name : null;
    if (says === said.current) return;
    said.current = says;
    onUnderHeader?.(says);
  }, [name, onUnderHeader, places]);
  // The page can get another name meanwhile, as when a record is covered, or lose its title.
  useEffect(look);
  // The header outlives a page that begins anew with another `key`.
  useEffect(
    () => () => {
      if (said.current === null) return;
      said.current = null;
      onUnderHeader?.(null);
    },
    [onUnderHeader],
  );
  return {
    isUnder,
    onScroll: (to: number) => {
      scrolled.current = to;
      setUnder(to > 0);
      look();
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

/** Where something is, from the top of the page. */
type Place = { top: number; bottom: number };

/** What has to be known of the field where they type. */
type TypedIn = Pick<Findable, "box" | "whole" | "isLong" | "isTyped">;

/** Tells `then` where something is, or null if it is nowhere. */
function placeOf(
  what: RefObject<HostInstance | null> | null | undefined,
  all: RefObject<View | null>,
  then: (place: Place | null) => void,
): void {
  if (!what?.current || !all.current) return then(null);
  what.current.measureLayout(
    all.current,
    (_x, y, _width, height) => then({ top: y, bottom: y + height }),
    () => then(null),
  );
}

/** Lets the fields, the folds, the title and the foot of a page find each other. */
function usePageParts(
  scroll: RefObject<ScrollView | null>,
  all: RefObject<View | null>,
  { setFoot, setOffers }: Pick<PageParts, "setFoot" | "setOffers">,
  clock: number,
  kind: Kind | undefined,
) {
  const isStill = useReduceMotion();
  const fields = useRef(new Map<string, Findable>());
  const folds = useRef(new Set<(name: string) => boolean>());
  const title = useRef<RefObject<HostInstance | null>>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const places = useRef<Places>({ title: null, headEnds: 0 });
  /** How much of the page is seen at once. 0: not known yet. */
  const seen = useRef(0);
  /** What the page is on its way to, and until when. */
  const goal = useRef<{ field: Findable; until: number }>(null);
  /** How far it has moved. */
  const scrolled = useRef(0);
  /** The field that they type in. Null once they move the page themselves. */
  const typed = useRef<TypedIn>(null);
  useEffect(() => () => clearTimeout(waiting.current), []);

  /**
   * Goes to the beginning of something, or of the `whole` that it is in if both have room. Of a field
   * where they type that is higher than the room, it goes to the lower end, as `keepInSight` does:
   * while the keyboard is there, only the field says what is wrong with it.
   */
  const goToGoal = useCallback(
    (at: Place, whole: Place | null, isTyped: boolean) => {
      const most = seen.current - clock - ABOVE_FIELD - BELOW_FIELD;
      if (isTyped && seen.current > 0 && at.bottom - at.top > most) {
        const y = Math.max(0, at.bottom + BELOW_FIELD - seen.current);
        scroll.current?.scrollTo({ y, animated: !isStill });
        return;
      }
      const { title, headEnds } = places.current;
      const headTop = title?.top ?? headEnds;
      const ends = Math.max(title?.bottom ?? 0, headEnds);
      const room = seen.current - clock - ABOVE_FIELD;
      const y = whole && at.bottom - whole.top <= room ? whole.top : at.top;
      let to = Math.max(0, y - ABOVE_FIELD - clock);
      // Never half of a title: all of it if there is room for both, and else none of it.
      if (to > 0 && to + clock > headTop && to + clock < ends && y >= ends) {
        to = at.bottom + space.s4 <= seen.current ? 0 : ends - clock;
      }
      scroll.current?.scrollTo({ y: to, animated: !isStill });
    },
    [clock, isStill, scroll],
  );
  /** Moves only as far as it has to, so that all of the field where they type is in sight. */
  const keepInSight = useCallback(
    (at: Place, whole: Place | null, isLong: boolean) => {
      if (seen.current === 0) return;
      const room = seen.current - clock - ABOVE_FIELD - BELOW_FIELD;
      const fits = (from: Place, to: Place) => to.bottom - from.top <= room;
      const [from, to] =
        whole && fits(whole, whole)
          ? [whole, whole]
          : whole && fits(at, whole)
            ? [at, whole]
            : [at, at];
      const isHigher = !fits(from, to);
      // With large text not even one field may fit. Then what they type and what is wrong with it
      // count more than the question. In many lines the phone finds the one where they are.
      if (isHigher && isLong) return;
      const highest = from.top - ABOVE_FIELD - clock;
      const lowest = to.bottom + BELOW_FIELD - seen.current;
      const now = scrolled.current;
      const y = Math.max(0, isHigher ? lowest : Math.min(highest, Math.max(lowest, now)));
      if (Math.abs(y - now) > 1) scroll.current?.scrollTo({ y, animated: !isStill });
    },
    [clock, isStill, scroll],
  );

  const follow = useCallback(() => {
    const isOnItsWay = goal.current !== null && Date.now() <= goal.current.until;
    // Once they type nowhere, nothing has to be kept in sight.
    const now = TextInput.State.currentlyFocusedInput() ? typed.current : null;
    const field: TypedIn | null | undefined = isOnItsWay ? goal.current?.field : now;
    if (!field) return;
    placeOf(field.box, all, (at) =>
      placeOf(field.whole, all, (whole) => {
        if (!at) return;
        if (isOnItsWay) goToGoal(at, whole, field.isTyped ?? false);
        else keepInSight(at, whole, field.isLong ?? false);
      }),
    );
  }, [all, goToGoal, keepInSight]);

  const goTo = useCallback(
    (field: Findable) => {
      // First: a phone moves by itself to where they type, and less far.
      field.focus();
      // It may have had the focus already, and then the phone doesn't say so again.
      if (field.isTyped) typed.current = field;
      goal.current = { field, until: Date.now() + FOLLOWS };
      follow();
    },
    [follow],
  );

  const onTitle = useCallback(() => {
    const heading = title.current?.current;
    if (!heading || !all.current) return;
    heading.measureLayout(
      all.current,
      (_x, y, _width, height) => {
        places.current.title = { top: y, bottom: y + height };
      },
      () => {},
    );
  }, [all]);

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
      typesIn: (field: TypedIn) => {
        typed.current = field;
        // They chose another one than the page was on its way to.
        if (goal.current && goal.current.field.box !== field.box) goal.current = null;
        follow();
      },
      labelOf: (name: string) => fields.current.get(name)?.label,
      setTitle: (heading: RefObject<HostInstance | null>) => {
        title.current = heading;
        return () => {
          if (title.current !== heading) return;
          title.current = null;
          places.current.title = null;
        };
      },
      onTitle,
      kind,
      setFoot,
      setOffers,
    }),
    [follow, goTo, onTitle, kind, setFoot, setOffers],
  );
  return {
    value,
    title,
    places,
    onHead: (bottom: number) => {
      places.current.headEnds = bottom;
    },
    /** The keyboard or the foot takes more or less of the page. */
    onSeen: (height: number) => {
      if (height === seen.current) return;
      seen.current = height;
      follow();
    },
    onGrown: () => {
      onTitle();
      follow();
    },
    onMoved: (to: number) => {
      scrolled.current = to;
    },
    /** They move it themselves now. */
    onTheirs: () => {
      goal.current = null;
      typed.current = null;
    },
  };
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
  under: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.hairline,
  },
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
