import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState, type ComponentProps, type ReactNode } from "react";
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
import { corners, MOST_WIDE, tagColors } from "../ui/looks";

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

/** From edge to edge. The icon has the same ground as the head, so it is the tile itself. */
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
          <View style={styles.icon}>
            <KindIcon kind={kind} size={64} />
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
            {marks.join(" · ")}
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
  // The room around the lines of the icon goes, so that they begin where the words do.
  icon: { margin: -space.s4 },
  tag: { paddingTop: space.s2 },
  edge: {
    maxWidth: "100%",
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: corners.pill,
  },
});
