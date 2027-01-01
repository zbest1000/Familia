import { APP_NAME } from "@familia/copy";
import { space } from "@familia/tokens";
import { LETTERS, Text } from "@familia/ui-mobile";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View, type Text as RNText } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import {
  Foot,
  ICONS,
  IntoView,
  readFrom,
  Screen,
  Signed,
  SKY_HEIGHT,
  useGrown,
  useLargeText,
} from "../../ui";
import { Fade } from "../../ui/Fade";
import { colors, MIN_TARGET } from "../../ui/looks";
import { useNamedSky } from "../named-sky";

import { Dots } from "./Dots";
import { PinPad, type Pad } from "./PinPad";

/**
 * One line below the title. `problem`: something went wrong. `wait`: a fact, and no mistake. `news`: they
 * must know it. With large text the page goes to those three, so that none is cut off.
 */
export type Line = { text: string; is?: "problem" | "wait" | "news" | undefined };

type Props = {
  title: string;
  /** Keeps the room of two lines, so that nothing jumps when it changes. Not with large text. */
  line?: Line | null;
  /** Only as high as its words, because `more` needs the room. */
  isLineShort?: boolean;
  /** More to read below that line. */
  more?: ReactNode;
  pad?: Pad;
  /** Opens the kept emergency card. It is always in sight, however large the text is. */
  card?: ReactNode;
  /** What else they can do, each as a button. They are in the middle below the pad. */
  ways?: ReactNode;
  /** About how high `card` and `ways` are, for the height of the sky. */
  waysHigh?: number;
  /** What the page asks for now. When it changes, a screen reader goes on from the title. */
  step?: string;
  /** One of the pages of the app, with its header. Without the sky. */
  isInPages?: boolean;
  /** In place of `pad`: what stays at the lower edge. */
  foot?: ReactNode;
};

/** The title, two lines, the dots, the pad and all between them, with normal text. */
const REST = 462;
const LOWEST_SKY = 48;
/** The name of the app in a line of its own. */
const NAME_HIGH = 24;
/** From this height on, without the bars of the phone, what is below the keys stands further from them. */
const ROOMY = 620;
/** With large text the title stays in one line on most phones. It is large already. */
const LARGEST_TITLE = 1.5;
/** How far above the dots it fades out while there is more to read. */
const FADES = space.s6;

/**
 * The frame of every page of the lock. The pad stays in sight however large the text is: what stands
 * above it scrolls. Nothing in it says who the phone belongs to.
 */
export function LockFrame(props: Props) {
  const isLarge = useLargeText();
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  if (props.isInPages) return <Page {...props} isLarge={isLarge} />;
  const isRoomy = height - top - bottom >= ROOMY;
  const room = height - top - bottom - REST - (props.waysHigh ?? 0) - (isRoomy ? space.s2 : 0);
  if (isLarge || room < LOWEST_SKY) {
    return <Alone {...props} isLarge={isLarge} hasName={isLarge || room >= NAME_HIGH} />;
  }
  return <WithSky {...props} high={Math.round(Math.min(SKY_HEIGHT, room))} />;
}

/** With large text, or on a small phone, the words need the room of the sky. */
function Alone(props: Props & { isLarge: boolean; hasName: boolean }) {
  return (
    <>
      <StatusBar style="dark" />
      <Page {...props} />
    </>
  );
}

function WithSky({ high, ...props }: Props & { high: number }) {
  const sky = useNamedSky(high);
  return (
    <>
      <StatusBar style={sky.signs} />
      <Page {...props} sky={sky} isLarge={false} />
    </>
  );
}

function Page({
  title,
  line,
  more,
  pad,
  card,
  ways,
  step = "",
  isInPages = false,
  foot,
  sky,
  isLarge,
  isLineShort = false,
  hasName = false,
}: Props & { sky?: ReturnType<typeof useNamedSky>; isLarge: boolean; hasName?: boolean }) {
  const heading = useRef<RNText>(null);
  const before = useRef(isInPages ? step : null);
  useEffect(() => {
    // It takes the place of what was there, which a screen reader doesn't notice. The navigator does
    // that for a page that was opened.
    if (before.current !== step) readFrom(heading);
    before.current = step;
  }, [step]);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isRoomy = height - insets.top - insets.bottom >= ROOMY;
  const [isMore, setMore] = useState(false);
  // With large text it can't be below the keys, and in what scrolls nobody would see it.
  const onTop = isLarge && card ? card : null;
  const inside = useMemo(() => (onTop ? { ...insets, top: 0 } : insets), [insets, onTop]);
  const below = onTop ? null : card;
  const waysIn =
    below || ways ? (
      <View style={styles.ways}>
        {below}
        {ways}
      </View>
    ) : null;
  return (
    <View style={styles.all}>
      {onTop ? <View style={[styles.onTop, { marginTop: insets.top }]}>{onTop}</View> : null}
      <SafeAreaInsetsContext.Provider value={inside}>
        <View style={styles.all}>
          <Screen
            is={isInPages ? "opened" : "alone"}
            head={isInPages ? "own" : "none"}
            resetOn={step}
            endsAtFoot={pad !== undefined}
            onMore={setMore}
            {...(sky && { top: sky.picture, clockGround: sky.clockGround, onScroll: sky.onScroll })}
            foot={
              pad ? (
                <Foot isPlain>
                  {isMore ? <MoreAbove /> : null}
                  <Dots entered={pad.entered} isQuiet={pad.isQuiet} />
                  <View style={styles.pad}>
                    <PinPad {...pad} />
                  </View>
                  {isLarge ? null : (
                    // Also if it is empty, so that the keys stay where they are from step to step.
                    <View testID="below-keys" style={[styles.below, isRoomy && styles.further]}>
                      {waysIn}
                    </View>
                  )}
                </Foot>
              ) : (
                (foot ?? null)
              )
            }
          >
            <View style={[styles.words, pad && styles.atFoot]}>
              {/* With large text what they must know now needs its room. */}
              {hasName && !(isLarge && line) ? (
                <Text variant="label" style={styles.middle}>
                  {APP_NAME}
                </Text>
              ) : null}
              <Text
                ref={heading}
                variant="h1"
                accessibilityRole="header"
                maxFontSizeMultiplier={LARGEST_TITLE}
                style={styles.middle}
              >
                {title}
              </Text>
              {line === undefined || (isLarge && !line) ? null : (
                <Below line={line} isShort={isLineShort || isLarge} isLarge={isLarge} />
              )}
              {more}
              {/* With large text the pad needs all the room at the lower edge. */}
              {pad && isLarge ? waysIn : null}
            </View>
            {pad ? null : waysIn}
          </Screen>
        </View>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

/** Not all of the words have room: they fade out above an edge. */
function MoreAbove() {
  return (
    <View pointerEvents="none" testID="more" style={styles.more}>
      <Fade edge="bottom" solid={0} fades={FADES} />
    </View>
  );
}

function Below({
  line,
  isShort,
  isLarge,
}: {
  line: Line | null;
  isShort: boolean;
  isLarge: boolean;
}) {
  const twoLines = 2 * useGrown()(LETTERS.body.lineHeight);
  const minHeight = isShort ? 0 : twoLines;
  const words =
    line?.is === "problem" || line?.is === "wait" ? (
      <View accessible>
        <Signed
          lines={line.is === "wait" ? ICONS.clock : ICONS.wrong}
          color={line.is === "wait" ? colors.text : colors.alarm}
          text={line.text}
        />
      </View>
    ) : line ? (
      <Text emphasis={line.is === "news" ? "primary" : "secondary"} style={styles.middle}>
        {line.text}
      </Text>
    ) : null;
  return (
    <View style={[styles.line, { minHeight }]}>
      {/* A wait counts down, and is still the same one. */}
      {isLarge && line?.is ? <IntoView key={line.is}>{words}</IntoView> : words}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flex: 1, backgroundColor: colors.page },
  onTop: { alignItems: "center", paddingTop: space.s2, paddingHorizontal: space.s4 },
  words: { gap: space.s2, paddingTop: space.s1 },
  // What is free stands above the title: people look at the keys, and read there what went wrong.
  atFoot: { flexGrow: 1, justifyContent: "flex-end" },
  middle: { alignSelf: "center", textAlign: "center" },
  line: { alignItems: "center" },
  more: {
    position: "absolute",
    top: -FADES - space.s3,
    left: -space.s4,
    right: -space.s4,
    height: FADES,
    borderBottomWidth: 1,
    borderBottomColor: colors.edge,
  },
  pad: { paddingTop: space.s2 },
  ways: { alignItems: "center", gap: space.s2 },
  below: { minHeight: MIN_TARGET },
  further: { paddingTop: space.s2, minHeight: MIN_TARGET + space.s2 },
});
