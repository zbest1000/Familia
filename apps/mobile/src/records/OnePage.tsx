import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useContext, useState, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import {
  Button,
  colorsOf,
  Foot,
  Heading,
  ICONS,
  KindIcon,
  Screen,
  Tag,
  Text,
  type Kind,
} from "../ui";
import { colors, corners, MOST_WIDE, tagColors } from "../ui/looks";
import { Around } from "../ui/page";

import { inOneLine } from "./about";
import { Cover } from "./Cover";

import type { useShown } from "./use-shown";

type About = {
  kind: Kind;
  title: string;
  /** The most useful thing about it. */
  line?: string | null | undefined;
  tag?: ComponentProps<typeof Tag> | undefined;
  /** What to know before relying on it. */
  marks?: string[];
};

/**
 * The page of one record or document: a head in the color of its kind, and below it what is known.
 * A sensitive one is covered until they press Show, and Hide is always in reach after that: in the
 * head, and at the lower edge once the head has moved away.
 */
export function OnePage({
  done = null,
  ...page
}: ComponentProps<typeof Page> & {
  /** What was just done here and changed the head: the page goes to its top, and says it there. */
  done?: string | null;
}) {
  const around = useContext(Around);
  // `Screen` says it as it does what was done on the page before, with all of the head in view.
  const said = (page.shown.isShown ? done : null) ?? around.said ?? null;
  return (
    <Around value={{ ...around, said }}>
      <Page {...page} />
    </Around>
  );
}

function Page({
  about,
  cover,
  isSensitive,
  shown: { isShown, show, hide },
  children,
}: {
  about: About;
  cover: Omit<ComponentProps<typeof Cover>, "onShow">;
  isSensitive: boolean;
  shown: ReturnType<typeof useShown>;
  children: ReactNode;
}) {
  const [headEnds, setHeadEnds] = useState(Infinity);
  const [scrolled, setScrolled] = useState(false);
  if (!isShown) {
    // The page begins at its head again.
    const onShow = () => {
      setScrolled(false);
      show();
    };
    return (
      <Screen head="own" resetOn="covered">
        <Cover {...cover} onShow={onShow} />
      </Screen>
    );
  }
  const onHide = isSensitive ? hide : null;
  return (
    <Screen
      head="own"
      resetOn="shown"
      parts
      top={<Head {...about} onHide={onHide} onEnd={setHeadEnds} />}
      onScroll={(y) => setScrolled(y > headEnds)}
      foot={
        onHide && scrolled ? (
          <Foot>
            <HideButton onPress={onHide} />
          </Foot>
        ) : undefined
      }
    >
      {children}
    </Screen>
  );
}

const HideButton = ({ onPress }: { onPress: () => void }) => (
  <Button look="second" icon={ICONS.hide} label={t("en", "phone.records.hide")} onPress={onPress} />
);

/** From edge to edge. The head has the color of the kind, so the tile of the icon is white. */
function Head({
  kind,
  title,
  line,
  tag,
  marks = [],
  onHide,
  onEnd,
}: About & { onHide: (() => void) | null; onEnd: (y: number) => void }) {
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => onEnd(layout.y + layout.height)}
      style={{ backgroundColor: colorsOf(kind).soft }}
    >
      <View style={styles.head}>
        <View style={styles.first}>
          <View style={styles.tile}>
            <KindIcon kind={kind} bare />
          </View>
          {onHide ? <HideButton onPress={onHide} /> : null}
        </View>
        <Heading level={1}>{title}</Heading>
        {line ? <Text>{line}</Text> : null}
        {tag ? (
          <View style={styles.tag}>
            {/* Its own ground is nearly that of the head, so it has an edge in the color of its words. */}
            <View style={[styles.edge, { borderColor: tagColors[tag.look ?? "quiet"].text }]}>
              <Tag {...tag} />
            </View>
          </View>
        ) : null}
        {marks.length > 0 ? (
          <Text variant="bodySmall" emphasis="secondary">
            {inOneLine(marks)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    width: "100%",
    maxWidth: MOST_WIDE,
    alignSelf: "center",
    gap: space.s1,
    paddingHorizontal: space.s4,
    paddingTop: space.s4,
    paddingBottom: space.s5,
  },
  first: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 48,
    marginBottom: space.s2,
  },
  tile: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: corners.answer,
    backgroundColor: colors.page,
  },
  tag: { paddingTop: space.s2 },
  edge: {
    maxWidth: "100%",
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: corners.pill,
  },
});
