import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Children, createContext, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { Icon, ICONS, KindIcon, type Kind } from "./Icon";
import { colors, corners } from "./looks";
import { useLargeText } from "./phone";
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
  /** At the right. It goes below the title if both don't fit. */
  value?: string | undefined;
  /** The value only says how many there are, and is as quiet as a note. */
  isCount?: boolean;
  tag?: { text: string; look?: TagLook } | undefined;
  /** Without one it is only read. */
  onPress?: (() => void) | undefined;
  /** Says so, because it leaves the app. */
  opensWebsite?: boolean;
  /** Something else to press, such as a switch. It is not a part of what the row opens. */
  beside?: ReactNode;
  /** In place of all of the above, for a screen reader. */
  accessibilityLabel?: string;
};

/** A row that can be pressed all over. Put it in `Rows`. */
export function Row({ beside, ...row }: Props) {
  if (!beside) return <Pressed {...row} />;
  return (
    <View style={styles.two}>
      <View style={styles.first}>
        <Pressed {...row} />
      </View>
      <View style={styles.beside}>{beside}</View>
    </View>
  );
}

function Pressed({
  title,
  note,
  kind,
  value,
  isCount = false,
  tag,
  onPress,
  opensWebsite = false,
  accessibilityLabel,
}: Omit<Props, "beside">) {
  const isLarge = useLargeText();
  const mark = opensWebsite ? t("en", "phone.onWebsite") : null;
  const notes = [note ?? []].flat();
  const name =
    accessibilityLabel ?? [title, ...notes, value, tag?.text, mark].filter(Boolean).join(", ");
  const inside = (
    <>
      {kind ? (
        // Beside the first words of a long note, not somewhere in the middle of it.
        <View style={Array.isArray(note) && styles.top}>
          <KindIcon kind={kind} />
        </View>
      ) : null}
      <View style={[styles.middle, isLarge && styles.below]}>
        <View style={isLarge ? undefined : [styles.words, notes.length > 0 && styles.withNote]}>
          <Text strong>{title}</Text>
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
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={name} style={styles.row}>
        {inside}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={opensWebsite ? "link" : "button"}
      accessibilityLabel={name}
      accessibilityHint={opensWebsite ? t("en", "phone.onWebsite.hint") : undefined}
      onPress={onPress}
      android_ripple={{ color: colors.hairline }}
      style={({ pressed }) => [styles.row, pressed && Platform.OS === "ios" && styles.pressed]}
    >
      {inside}
      <Icon lines={opensWebsite ? ICONS.website : ICONS.goOn} color={colors.chevron} />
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
  pressed: { backgroundColor: colors.soft },
  top: { alignSelf: "flex-start" },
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
