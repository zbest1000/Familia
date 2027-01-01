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
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type HostInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AboveKeyboard } from "./AboveKeyboard";
import { Fade } from "./Fade";
import { Heading } from "./Heading";
import { KindIcon, type Kind } from "./Icon";
import { colors, MOST_WIDE } from "./looks";
import {
  Around,
  PageContext,
  readFrom,
  usePage,
  type Findable,
  type OpensWith,
  type PageParts,
  type Part,
} from "./page";
import { useClockFade, useKeyboard, useMove, useReduceMotion, useScreenReader } from "./phone";
import { BehindClock, type ClockGround } from "./Sky";
import { Said } from "./states";
import { TitleLine } from "./TitleLine";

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
  /**
   * With a `top`: one thing to press that is always there, below the clock at the right. What scrolls
   * goes under it, so it has a ground of its own.
   */
  pinned?: ReactNode;
  /** How far it has moved up. */
  onScroll?: (scrolled: number) => void;
  /** What is on it belongs to the foot, so the end of it stands right above that. */
  endsAtFoot?: boolean;
  /** Whether something of it is below what is in sight. */
  onMore?: (isMore: boolean) => void;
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
  pinned,
  onScroll,
  endsAtFoot = false,
  onMore,
  children,
}: Props) {
  const frame = useRef<View>(null);
  const scroll = useRef<ScrollView>(null);
  const all = useRef<View>(null);
  const saidAt = useRef<View>(null);
  const [above, setAbove] = useState(0);
  const [hasFoot, setFoot] = useState(false);
  const [offers, setOffers] = useState(false);
  const insets = useSafeAreaInsets();
  const fades = useClockFade();
  const around = useContext(Around);
  // What goes up to the top edge moves behind the clock. An opened page is below its header.
  const clock = top && is !== "opened" ? insets.top : 0;
  const kindInHead = head === "page" ? (kind ?? around.kind) : undefined;
  const page = usePageParts(scroll, all, saidAt, { setFoot, setOffers }, kindInHead, {
    clock,
    // Clear of what fades out below the clock. Below a header nothing does.
    above: is === "opened" ? ABOVE_FIELD : Math.max(ABOVE_FIELD, fades),
  });
  useReset(resetOn, scroll, page.title);
  const said = (ofHere === undefined ? around.said : ofHere) ?? null;
  // It stands at the top, and they may have been further down in the list.
  const { onOpened } = page;
  useEffect(() => {
    if (said) onOpened();
  }, [said, onOpened]);

  const hasTitle = head === "page" || head === "compact";
  const named = title ?? around.title;
  const watch = useTitleGone(head === "none" ? undefined : named, page.places);
  // Around what scrolls, not on it: that would move through its own padding, behind the clock.
  const room = {
    paddingTop: is === "opened" || top ? 0 : insets.top,
    paddingLeft: insets.left,
    paddingRight: insets.right,
  };
  const paddingBottom = endsAtFoot ? 0 : roomBelow(is, hasFoot, insets.bottom, around.roomBelow);
  const size = useRef({ seen: 0, all: 0, moved: 0 });
  const measured = (some: Partial<typeof size.current>) => {
    const { seen, all, moved } = Object.assign(size.current, some);
    // Nothing is in the padding at its end.
    const atEnd = paddingBottom + (endsAtFoot ? space.s2 : space.s4);
    onMore?.(seen > 0 && all - atEnd - moved - seen > 1);
  };

  // The keyboard is measured from the top of the phone, but the frame from the bar above it.
  const measure = () => frame.current?.measureInWindow((_x, y) => setAbove(Math.max(0, y || 0)));

  return (
    <PageContext value={page.value}>
      <View ref={frame} onLayout={measure} style={[styles.frame, room]}>
        {/* First, so that a screen reader finds it wherever the page is. */}
        {pinned ? (
          <View
            style={[styles.pinned, { top: insets.top + space.s2, right: insets.right + space.s4 }]}
          >
            {pinned}
          </View>
        ) : null}
        <AboveKeyboard above={above}>
          <ScrollView
            ref={scroll}
            // A button works at once while the keyboard is there.
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            contentContainerStyle={[styles.content, { paddingBottom }]}
            onLayout={({ nativeEvent }) => {
              page.onSeen(nativeEvent.layout.height);
              measured({ seen: nativeEvent.layout.height });
            }}
            onContentSizeChange={(_width, height) => {
              page.onGrown();
              measured({ all: height });
            }}
            onScrollBeginDrag={page.onTheirs}
            onScroll={({ nativeEvent }) => {
              page.onMoved(nativeEvent.contentOffset.y);
              watch.onScroll(nativeEvent.contentOffset.y);
              onScroll?.(nativeEvent.contentOffset.y);
              measured({ moved: nativeEvent.contentOffset.y });
            }}
            scrollEventThrottle={16}
            {...(refresh && { refreshControl: <Pull refresh={refresh} /> })}
          >
            <View ref={all} collapsable={false} style={styles.all}>
              {top}
              <View style={[styles.body, narrow && styles.narrow, endsAtFoot && styles.nearFoot]}>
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
                  {said ? (
                    <View ref={saidAt} collapsable={false}>
                      <Said text={said} />
                    </View>
                  ) : null}
                  {children}
                </View>
              </View>
            </View>
          </ScrollView>
          {foot}
        </AboveKeyboard>
        {/* A header has a line below it. Without one, what moves up fades out below the clock, or its
          letters would touch those of the clock. */}
        {is === "opened" ? (
          <UnderHeader isThere={watch.isUnder} />
        ) : top ? (
          clockGround && <BehindClock {...clockGround} />
        ) : watch.isUnder ? (
          <Fade edge="top" solid={insets.top} fades={fades} />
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

/** The line below the header, once something of the page is under it. */
function UnderHeader({ isThere }: { isThere: boolean }) {
  const opacity = useMove(isThere, motion.default.duration);
  return <Animated.View pointerEvents="none" style={[styles.under, { opacity }]} />;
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

/** The same for each of them, in their order. */
function placesOf(
  parts: readonly (Part | null | undefined)[],
  all: RefObject<View | null>,
  then: (places: (Place | null)[]) => void,
): void {
  const [part, ...rest] = parts;
  if (parts.length === 0) return then([]);
  placeOf(part, all, (place) => placesOf(rest, all, (places) => then([place, ...places])));
}

/** Lets the fields, the folds, the title and the foot of a page find each other. */
function usePageParts(
  scroll: RefObject<ScrollView | null>,
  all: RefObject<View | null>,
  /** What was just done, while the page says it. */
  saidAt: Part,
  { setFoot, setOffers }: Pick<PageParts, "setFoot" | "setOffers">,
  kind: Kind | undefined,
  /** What is behind the clock, and how far below that a field stands that the page goes to. */
  { clock, above }: { clock: number; above: number },
) {
  const isStill = useReduceMotion();
  const isHeard = useScreenReader();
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
  /** What should be in sight when the page opens, and until when it is brought there. */
  const opens = useRef<{ what: OpensWith | null; until: number }>({ what: null, until: 0 });
  /** Where the page moves by itself, until it is there or they move it. */
  const moves = useRef<{ to: number; ends: ReturnType<typeof setTimeout> }>(null);
  /** Who wants to know whether a field is in sight. */
  const watching = useRef(new Set<() => void>());
  const stopMoving = useCallback(() => {
    clearTimeout(moves.current?.ends);
    moves.current = null;
  }, []);
  useEffect(
    () => () => {
      clearTimeout(waiting.current);
      stopMoving();
    },
    [stopMoving],
  );
  const lookAgain = useCallback(() => watching.current.forEach((look) => look()), []);
  const moveTo = useCallback(
    (to: number, animated: boolean) => {
      stopMoving();
      // It may not get there, at the end of a page. Then what counts is where it is.
      const ends = setTimeout(() => {
        moves.current = null;
        lookAgain();
      }, FOLLOWS);
      moves.current = { to, ends };
      scroll.current?.scrollTo({ y: to, animated });
      lookAgain();
    },
    [lookAgain, scroll, stopMoving],
  );

  /**
   * Goes to the beginning of something, or of the `whole` that it is in if both have room. Of a field
   * where they type that is higher than the room, it goes to the lower end, as `keepInSight` does:
   * while the keyboard is there, only the field says what is wrong with it.
   */
  const goToGoal = useCallback(
    (at: Place, whole: Place | null, isTyped: boolean) => {
      const most = seen.current - clock - above - BELOW_FIELD;
      if (isTyped && seen.current > 0 && at.bottom - at.top > most) {
        const y = Math.max(0, at.bottom + BELOW_FIELD - seen.current);
        return moveTo(y, !isStill);
      }
      const { title, headEnds } = places.current;
      const headTop = title?.top ?? headEnds;
      const ends = Math.max(title?.bottom ?? 0, headEnds);
      const room = seen.current - clock - above;
      const y = whole && at.bottom - whole.top <= room ? whole.top : at.top;
      let to = Math.max(0, y - above - clock);
      // Never half of a title: all of it if there is room for both, and else none of it.
      if (to > 0 && to + clock > headTop && to + clock < ends && y >= ends) {
        to = at.bottom + space.s4 <= seen.current ? 0 : ends - clock;
      }
      moveTo(to, !isStill);
    },
    [above, clock, isStill, moveTo],
  );
  /** Moves only as far as it has to, so that all of the field where they type is in sight. */
  const keepInSight = useCallback(
    (at: Place, whole: Place | null, isLong: boolean) => {
      if (seen.current === 0) return;
      const room = seen.current - clock - above - BELOW_FIELD;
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
      const highest = from.top - above - clock;
      const lowest = to.bottom + BELOW_FIELD - seen.current;
      const now = scrolled.current;
      const y = Math.max(0, isHigher ? lowest : Math.min(highest, Math.max(lowest, now)));
      if (Math.abs(y - now) > 1) moveTo(y, !isStill);
    },
    [above, clock, isStill, moveTo],
  );
  /**
   * Opens the page with something in sight that is far down, such as the week of today. It stays at its
   * top if that has room, and else begins at the first whole part from which it has: below the head,
   * or at one of `starts`, so that nothing is cut. It never moves past what was just done, or past
   * what they must not miss.
   */
  const open = useCallback(() => {
    const { what, until } = opens.current;
    // Someone who listens begins at the title.
    if (!what || Date.now() > until || seen.current === 0 || isHeard) return;
    const { first, last, starts, notPast } = what;
    placesOf([first, last, saidAt, notPast, ...starts], all, ([at, end, ...others]) => {
      if (!at) return;
      const [said, unmissed, ...begins] = others;
      const { headEnds } = places.current;
      const needs = (to: Place) => to.bottom + BELOW_FIELD - seen.current;
      const mostTo = Math.min(at.top, said?.top ?? at.top, unmissed?.top ?? at.top) - clock;
      const near = [0, headEnds].filter((to) => to === 0 || to <= mostTo);
      const far = begins
        .map((place) => (place ? place.top - above - clock : 0))
        // With very little room, at that part itself.
        .concat(at.top - clock)
        .filter((to) => to > 0 && to <= mostTo);
      const from = (part: Place | null | undefined, ways: number[]) =>
        part ? ways.find((to) => needs(part) <= to) : undefined;
      const y = from(end, near) ?? from(at, [...near, ...far]) ?? 0;
      // At once: they have not begun to read.
      if (Math.abs(y - (moves.current?.to ?? scrolled.current)) > 1) moveTo(y, false);
    });
  }, [above, all, clock, isHeard, moveTo, saidAt]);

  const follow = useCallback(() => {
    const isOnItsWay = goal.current !== null && Date.now() <= goal.current.until;
    // Once they type nowhere, nothing has to be kept in sight.
    const now = TextInput.State.currentlyFocusedInput() ? typed.current : null;
    const field: TypedIn | null | undefined = isOnItsWay ? goal.current?.field : now;
    if (!field) return open();
    placeOf(field.box, all, (at) =>
      placeOf(field.whole, all, (whole) => {
        if (!at) return;
        if (isOnItsWay) goToGoal(at, whole, field.isTyped ?? false);
        else keepInSight(at, whole, field.isLong ?? false);
      }),
    );
  }, [all, goToGoal, keepInSight, open]);

  const goTo = useCallback(
    (field: Findable) => {
      // First: a phone moves by itself to where they type, and less far.
      field.focus();
      // It may have had the focus already, and then the phone doesn't say so again.
      if (field.isTyped) typed.current = field;
      goal.current = { field, until: Date.now() + FOLLOWS };
      opens.current.until = 0;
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
        opens.current.until = 0;
        // They chose another one than the page was on its way to.
        if (goal.current && goal.current.field.box !== field.box) goal.current = null;
        follow();
      },
      labelOf: (name: string) => fields.current.get(name)?.label,
      watchField: (name: string, heard: (isSeen: boolean | null) => void) => {
        const look = () => {
          if (seen.current === 0) return heard(null);
          placeOf(fields.current.get(name)?.box, all, (at) => {
            if (!at) return heard(null);
            const from = moves.current?.to ?? scrolled.current;
            // What is wrong stands at its lower end.
            const isBelowClock = at.bottom > from + clock + above;
            heard(isBelowClock && at.bottom <= from + seen.current + 1);
          });
        };
        watching.current.add(look);
        look();
        return () => void watching.current.delete(look);
      },
      opensWith: (what: OpensWith) => {
        opens.current = { what, until: Date.now() + FOLLOWS };
        open();
        return () => {
          opens.current = { what: null, until: 0 };
        };
      },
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
    [above, all, clock, follow, goTo, onTitle, open, kind, setFoot, setOffers],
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
      lookAgain();
    },
    onGrown: () => {
      onTitle();
      follow();
      lookAgain();
    },
    onMoved: (to: number) => {
      scrolled.current = to;
      if (moves.current && Math.abs(moves.current.to - to) <= 1) stopMoving();
      if (!moves.current) lookAgain();
    },
    /** The page is as if it had just opened: it says at its top what was done. */
    onOpened: useCallback(() => {
      stopMoving();
      // The phone says so only later.
      scrolled.current = 0;
      scroll.current?.scrollTo({ y: 0, animated: false });
      opens.current.until = Date.now() + FOLLOWS;
      open();
    }, [open, scroll, stopMoving]),
    /** They move it themselves now. */
    onTheirs: () => {
      goal.current = null;
      typed.current = null;
      opens.current.until = 0;
      stopMoving();
    },
  };
}

/**
 * What stays at the lower edge of a page: see `foot` of `Screen`. It is only there while something
 * is in it, so a part that has nothing to say gives null and no `Foot`. `isPlain`: without the line
 * above it, where it belongs to what stands there.
 */
export function Foot({ isPlain = false, children }: { isPlain?: boolean; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const isTyping = useKeyboard();
  const { setFoot } = usePage();
  useEffect(() => {
    setFoot(true);
    return () => setFoot(false);
  }, [setFoot]);
  // The keyboard covers the lower edge of the phone, so there is nothing to keep clear of.
  return (
    <View
      style={[
        styles.foot,
        { paddingBottom: space.s3 + (isTyping ? 0 : bottom) },
        isPlain && styles.plainFoot,
      ]}
    >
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
  nearFoot: { paddingBottom: space.s2 },
  headOfNarrow: { paddingHorizontal: space.s2 },
  children: { flexGrow: 1, gap: space.s4 },
  // Further from the next question than from its own answer.
  questions: { gap: space.s6 },
  parts: { gap: space.s7 },
  head: { gap: space.s2, marginBottom: space.s5 },
  compact: { marginBottom: space.s3 },
  pinned: { position: "absolute", zIndex: 1 },
  under: {
    position: "absolute",
    top: 0,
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
  plainFoot: { borderTopWidth: 0 },
  footIn: {
    width: "100%",
    maxWidth: MOST_WIDE - 2 * space.s4,
    alignSelf: "center",
    gap: space.s2,
  },
});
