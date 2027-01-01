import { APP_NAME } from "@familia/copy";
import { space } from "@familia/tokens";
import { LETTERS, Text } from "@familia/ui-mobile";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View, type Text as RNText } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  Foot,
  ICONS,
  readFrom,
  Screen,
  Signed,
  SKY_HEIGHT,
  useGrown,
  useLargeText,
} from "../../ui";
import { colors } from "../../ui/looks";
import { useNamedSky } from "../named-sky";

import { Dots } from "./Dots";
import { PinPad, type Pad } from "./PinPad";

/** One line below the title. `problem`: something went wrong. `wait`: a fact, and no mistake. */
export type Line = { text: string; is?: "problem" | "wait" | undefined };

type Props = {
  title: string;
  /** Keeps the room of two lines, so that nothing jumps when it changes. */
  line?: Line | null;
  /** More to read below that line. */
  more?: ReactNode;
  pad?: Pad;
  /** What else they can do, each as a button. They are in the middle below the pad. */
  ways?: ReactNode;
  /** About how high `ways` are, for the height of the sky. */
  waysHigh?: number;
  /** What the page asks for now. When it changes, a screen reader goes on from the title. */
  step?: string;
  /** One of the pages of the app, with its header. Without the sky. */
  isInPages?: boolean;
  /** In place of `pad`: what stays at the lower edge. */
  foot?: ReactNode;
};

/** The title, two lines, the dots, the pad and all between them, with normal text. */
const REST = 424;
const LOWEST_SKY = 48;

/**
 * The frame of every page of the lock. The pad stays in sight however large the text is: what stands
 * above it scrolls. Nothing in it says who the phone belongs to.
 */
export function LockFrame(props: Props) {
  const isLarge = useLargeText();
  if (props.isInPages) return <Page {...props} isLarge={isLarge} />;
  return isLarge ? <Alone {...props} /> : <WithSky {...props} />;
}

/** With large text the words need the room of the sky. */
function Alone(props: Props) {
  return (
    <>
      <StatusBar style="dark" />
      <Page {...props} isLarge />
    </>
  );
}

function WithSky(props: Props) {
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const room = height - top - bottom - REST - (props.waysHigh ?? 0);
  const sky = useNamedSky(Math.round(Math.min(SKY_HEIGHT, Math.max(LOWEST_SKY, room))));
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
  ways,
  step = "",
  isInPages = false,
  foot,
  sky,
  isLarge,
}: Props & { sky?: ReturnType<typeof useNamedSky>; isLarge: boolean }) {
  const heading = useRef<RNText>(null);
  const before = useRef(isInPages ? step : null);
  useEffect(() => {
    // It takes the place of what was there, which a screen reader doesn't notice. The navigator does
    // that for a page that was opened.
    if (before.current !== step) readFrom(heading);
    before.current = step;
  }, [step]);
  const waysIn = ways ? <View style={styles.ways}>{ways}</View> : null;
  return (
    <Screen
      is={isInPages ? "opened" : "alone"}
      head={isInPages ? "own" : "none"}
      resetOn={step}
      {...(sky && { top: sky.picture, clockGround: sky.clockGround, onScroll: sky.onScroll })}
      foot={
        pad ? (
          <Foot isPlain>
            <Dots entered={pad.entered} />
            <View style={styles.pad}>
              <PinPad {...pad} />
            </View>
            {isLarge ? null : waysIn}
          </Foot>
        ) : (
          (foot ?? null)
        )
      }
    >
      <View style={styles.words}>
        {isInPages || sky ? null : (
          <Text variant="label" style={styles.middle}>
            {APP_NAME}
          </Text>
        )}
        <Text ref={heading} variant="h1" accessibilityRole="header" style={styles.middle}>
          {title}
        </Text>
        {line === undefined ? null : <Below line={line} />}
        {more}
      </View>
      {/* With large text the pad needs all the room at the lower edge. */}
      {!pad || isLarge ? waysIn : null}
    </Screen>
  );
}

function Below({ line }: { line: Line | null }) {
  const minHeight = 2 * useGrown()(LETTERS.body.lineHeight);
  return (
    <View style={[styles.line, { minHeight }]}>
      {line?.is ? (
        <View accessible>
          <Signed
            lines={line.is === "wait" ? ICONS.clock : ICONS.wrong}
            color={line.is === "wait" ? colors.text : colors.alarm}
            text={line.text}
          />
        </View>
      ) : line ? (
        <Text emphasis="secondary" style={styles.middle}>
          {line.text}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  words: { gap: space.s2, paddingTop: space.s1 },
  middle: { alignSelf: "center", textAlign: "center" },
  line: { alignItems: "center" },
  pad: { paddingTop: space.s2 },
  ways: { alignItems: "center" },
});
