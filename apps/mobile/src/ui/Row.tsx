import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { LETTERS, Text } from "@familia/ui-mobile";
import { Children, createContext, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Icon, ICONS, KindIcon, type Kind } from "./Icon";
import { Initials } from "./Initials";
import { colors, corners, VERY_LARGE } from "./looks";
import { useGrown, useLargeText, useSignScale } from "./phone";
import { Tag, type TagLook } from "./Tag";

/** Whether something is one of `Rows`, which draw the frame. */
export const InRows = createContext(false);

type Props = {
  title: string;
  /**
   * What is there, in a few words. Never what a sensitive record says. Several are below each other,
   * and all of each can be read, for a sentence that must not be cut.
   */
  note?: string | string[] | undefined;
  /** For the icon in front. Only where the rows are of different kinds. */
  kind?: Kind | undefined;
  /** The name of whoever it is about, for their initials in front. */
  person?: string | undefined;
  /** One of `ICONS`, for a sign that belongs to no kind of record. */
  icon?: string | undefined;
  /** At the right. It goes below the title if both don't fit. */
  value?: string | undefined;
  /** The value only says how many there are, and is as quiet as a note. */
  isCount?: boolean;
  tag?: { text: string; look?: TagLook } | undefined;
  /** Without one it is only read. */
  onPress?: (() => void) | undefined;
  /** `link` for what opens another app. */
  role?: "button" | "link";
  /** It does something here and opens no page, so it has no arrow. */
  actsHere?: boolean;
  disabled?: boolean;
  /** Says so, because it leaves the app. */
  opensWebsite?: boolean;
  /** Something else to press, such as a switch. It is not a part of what the row opens. */
  beside?: ReactNode;
  /** In place of all of the above, for a screen reader. */
  accessibilityLabel?: string;
};

/** The icon in front, and with very large text. */
const TILE = 44;
const SMALL_TILE = 36;
/** How much room the arrow takes with very large text. Most of it is empty. */
const ARROW = 12;
/** What a name and its note need at least beside a value. Any less, and long words would break. */
export const LEAST_WORDS = 124;
/** With more lines than this, the icon and the arrow stand beside the first ones. */
const TALL = 3.5;

/**
 * A row that can be pressed all over. Put it in `Rows`. With large text, what is `beside` it stands
 * below its words, at the right.
 */
export function Row({ beside, ...row }: Props) {
  const isLarge = useLargeText();
  if (!beside) return <Pressed {...row} />;
  return (
    <View style={!isLarge && styles.two}>
      <View style={!isLarge && styles.first}>
        <Pressed {...row} hasBeside hidesArrow={isLarge} />
      </View>
      <View style={[styles.beside, isLarge && styles.besideBelow]}>{beside}</View>
    </View>
  );
}

function Pressed({
  title,
  note,
  kind,
  person,
  icon,
  value,
  isCount = false,
  tag,
  onPress,
  opensWebsite = false,
  role = "button",
  actsHere = false,
  disabled = false,
  accessibilityLabel,
  hidesArrow = false,
  hasBeside = false,
}: Omit<Props, "beside"> & { hidesArrow?: boolean; hasBeside?: boolean }) {
  const isLarge = useLargeText();
  const isVeryLarge = useLargeText(VERY_LARGE);
  const { fontScale } = useWindowDimensions();
  const grown = useGrown();
  const scale = useSignScale();
  const [isTall, setTall] = useState(false);
  const [isValueBelow, setValueBelow] = useState(false);
  const off = disabled ? styles.offWords : undefined;
  const mark = opensWebsite ? t("en", "phone.onWebsite") : null;
  const notes = [note ?? []].flat();
  // Both stand beside the first line: with very large text always, so that all rows of a list are
  // alike, and else beside many lines. Beside a tag, which is in the middle, the arrow is there too.
  const isAtTop = Boolean(kind ?? person) && (isVeryLarge || (isTall && (isLarge || !tag)));
  const firstLine = grown(LETTERS.body.lineHeight);
  const middleOf = (size: number) => ({ paddingTop: Math.max(0, (firstLine - size) / 2) });
  const tile = isVeryLarge ? SMALL_TILE : TILE;
  const arrow = 24 * (isVeryLarge && !opensWebsite ? scale : 1);
  const name =
    accessibilityLabel ?? [title, ...notes, value, tag?.text, mark].filter(Boolean).join(", ");
  const inside = (
    <>
      {kind || person ? (
        <View style={isAtTop && [styles.top, middleOf(tile)]}>
          {kind ? (
            <KindIcon kind={kind} size={tile} />
          ) : (
            <Initials name={person ?? ""} size={tile} />
          )}
        </View>
      ) : null}
      {icon ? <Icon lines={icon} color={disabled ? colors.offText : colors.text} /> : null}
      <View
        onLayout={({ nativeEvent: { layout } }) => setTall(layout.height > TALL * firstLine)}
        style={[styles.middle, isLarge && styles.below]}
      >
        <View
          style={
            isLarge
              ? undefined
              : [
                  styles.words,
                  notes.length > 0 && styles.withNote,
                  // No word of them is broken to make room: then the value goes below.
                  notes.length > 0 && value !== undefined && { minWidth: LEAST_WORDS * fontScale },
                ]
          }
        >
          <Text strong {...(off && { style: off })}>
            {title}
          </Text>
          {notes.map((one) => (
            <Text
              key={one}
              variant="bodySmall"
              emphasis="secondary"
              // All of it with large text, where two lines are only a few words.
              {...(!isLarge && !Array.isArray(note) && { numberOfLines: 2 })}
            >
              {one}
            </Text>
          ))}
          {mark ? (
            <Text variant="label" emphasis="secondary">
              {mark}
            </Text>
          ) : null}
        </View>
        {value ? (
          <Text
            variant={isCount ? "bodySmall" : "value"}
            emphasis={isCount ? "secondary" : "primary"}
            // Its lines end where those of the other rows end, but only beside the words. Where it
            // has no room there, it begins as they do.
            onLayout={({ nativeEvent }) => setValueBelow(nativeEvent.layout.x === 0)}
            {...(!isLarge && !isValueBelow && { style: styles.value })}
          >
            {value}
          </Text>
        ) : null}
        {tag ? (
          <View>
            <Tag {...tag} />
          </View>
        ) : null}
      </View>
    </>
  );
  const look = [styles.row, isVeryLarge && (hasBeside ? styles.closer : styles.close)];
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={name} style={look}>
        {inside}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={opensWebsite ? "link" : role}
      accessibilityLabel={name}
      accessibilityHint={opensWebsite ? t("en", "phone.onWebsite.hint") : undefined}
      {...(disabled && { accessibilityState: { disabled }, disabled })}
      onPress={onPress}
      android_ripple={{ color: colors.hairline }}
      style={({ pressed }) => [
        look,
        icon !== undefined && styles.withSign,
        (disabled || (pressed && Platform.OS === "ios")) && styles.pressed,
      ]}
    >
      {inside}
      {hidesArrow || actsHere ? null : (
        <View
          style={[
            isAtTop && [styles.top, middleOf(arrow), !isVeryLarge && styles.besideTile],
            isVeryLarge && { marginHorizontal: opensWebsite ? -space.s1 : (ARROW - arrow) / 2 },
          ]}
        >
          <Icon
            lines={opensWebsite ? ICONS.website : ICONS.goOn}
            color={colors.chevron}
            size={opensWebsite && isVeryLarge ? 20 : arrow}
          />
        </View>
      )}
    </Pressable>
  );
}

/** Rows below each other, in one frame, with a line between them. */
export function Rows({ children }: { children: ReactNode }) {
  return (
    <InRows value={true}>
      <View style={styles.rows}>
        {Children.toArray(children).map((row, at) => (
          <View key={at} style={at > 0 ? styles.line : undefined}>
            {row}
          </View>
        ))}
      </View>
    </InRows>
  );
}

const styles = StyleSheet.create({
  rows: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: corners.card,
    backgroundColor: colors.page,
    overflow: "hidden",
  },
  line: { borderTopWidth: 1, borderTopColor: colors.hairline },
  two: { flexDirection: "row", alignItems: "center" },
  first: { flex: 1 },
  // Clearly apart from what the row opens.
  beside: { paddingLeft: space.s2, paddingRight: space.s4 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    minHeight: 64,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  // At its lower edge, so that it belongs to the words and can be reached.
  besideBelow: { alignSelf: "flex-end", paddingBottom: space.s2 },
  // A sign has no ground around it, so it needs a little more room than an icon.
  withSign: { gap: space.s4 },
  value: { textAlign: "right" },
  offWords: { color: colors.offText },
  close: { gap: space.s2, paddingHorizontal: space.s3 },
  // What is beside or below the words keeps the usual sides, so they do too.
  closer: { gap: space.s2 },
  pressed: { backgroundColor: colors.soft },
  top: { alignSelf: "flex-start" },
  // In the middle of the icon beside it.
  besideTile: { paddingTop: (TILE - 24) / 2 },
  middle: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s3,
    rowGap: space.s1,
  },
  below: { flexDirection: "column", flexWrap: "nowrap", alignItems: "flex-start" },
  // A value that needs more than what is left goes below.
  words: { flexGrow: 1, flexShrink: 1, flexBasis: "auto" },
  // A note can go on in the next line, so it doesn't push the value away.
  withNote: { flexBasis: "55%" },
});
