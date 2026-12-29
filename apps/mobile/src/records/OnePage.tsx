import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { inOneLine } from "../lib/one-line";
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
 * head, and at the lower edge once the head has moved away. Once its name has moved away, the header
 * says it. The name of a sensitive one is never there, also while it is shown: then it says only what
 * kind it is, as the route does.
 */
export function OnePage({
  done = null,
  about,
  cover,
  isSensitive,
  shown: { isShown, show, hide },
  children,
}: {
  /** What was just done here and changed the head: the page goes to its top, and says it there. */
  done?: string | null;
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
      title={isSensitive ? undefined : about.title}
      resetOn="shown"
      said={done ?? undefined}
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

/**
 * From edge to edge. It has the color of the kind, so the tile of the icon is white. Give it to
 * `Screen` as `top`.
 */
export function Head({
  kind,
  title,
  line,
  tag,
  marks = [],
  onHide = null,
  onEnd,
}: About & { onHide?: (() => void) | null; onEnd?: (y: number) => void }) {
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => onEnd?.(layout.y + layout.height)}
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
