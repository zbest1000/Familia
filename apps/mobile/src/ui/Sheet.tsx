import { t } from "@familia/copy";
import { motion, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useEffect, useRef, type ReactNode } from "react";
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  type Text as RNText,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { notice } from "../lib/notice";

import { Button, FillsWidth, InButtons } from "./Button";
import { colors, corners, looks, MIN_TARGET, MOST_WIDE } from "./looks";
import { readFrom } from "./page";
import { useMove } from "./phone";
import { Problem } from "./states";

type Props = {
  isOpen: boolean;
  title: string;
  /** Pressing beside it, or Back. Never while it is `busy`. */
  onClose: () => void;
  /** It works on something, and stays. */
  busy?: boolean;
  /** Never move on emergency pages. */
  still?: boolean;
  /** Its buttons, all as wide as each other. They stay in sight, whatever is above them and however large the text is. */
  foot?: ReactNode;
  children?: ReactNode;
};

/** A question over the page, from its lower edge. What only has to be said is a `notice`. */
export function Sheet({ isOpen, ...rest }: Props) {
  return isOpen ? <Open {...rest} /> : null;
}

function Open({
  title,
  onClose,
  busy = false,
  still = false,
  foot,
  children,
}: Omit<Props, "isOpen">) {
  const { height } = useWindowDimensions();
  const { bottom, left, right } = useSafeAreaInsets();
  const move = useMove(true, motion.sensitive.duration, { arrives: !still });
  const heading = useRef<RNText>(null);
  useEffect(() => notice.sheetOpens(), []);
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Modal
      transparent
      visible
      // It moves by itself, so that it doesn't where the phone should not move.
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
      onShow={() => readFrom(heading)}
    >
      <Animated.View style={[styles.veil, { opacity: move }]} />
      <KeyboardAvoidingView behavior="padding" style={styles.all}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("en", "phone.ui.close")}
          disabled={busy}
          onPress={close}
          style={styles.beside}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            looks.floats,
            {
              maxHeight: height * 0.85,
              paddingLeft: left,
              paddingRight: right,
              transform: [
                {
                  translateY: move.interpolate({
                    inputRange: [0, 1],
                    outputRange: [height / 2, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            alwaysBounceVertical={false}
            style={styles.scrolls}
            contentContainerStyle={[
              styles.inside,
              { paddingBottom: foot ? space.s3 : bottom + space.s5 },
            ]}
          >
            <Text ref={heading} variant="h2" accessibilityRole="header">
              {title}
            </Text>
            {/* What asks may be one of `Buttons`, but these stand below each other. */}
            <InButtons value={false}>{children}</InButtons>
          </ScrollView>
          {foot ? (
            <InButtons value={false}>
              <FillsWidth value={true}>
                <View style={[styles.foot, { paddingBottom: bottom + space.s5 }]}>{foot}</View>
              </FillsWidth>
            </InButtons>
          ) : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export type AskAgain = {
  label: string;
  onPress: () => void;
  /** They looked, and it is still there. Then `text` counts again: it warns of what is not done yet. */
  isStillThere?: boolean;
};

/**
 * The question before something that can't be undone. If nobody knows whether it worked, it stays,
 * says so as its `problem`, and offers to look again. For something sensitive, the title doesn't
 * name it.
 */
export function AskSheet({
  isOpen,
  title,
  text,
  yes,
  no,
  look = "danger",
  busy = false,
  problem = null,
  again,
  isUnsure = again !== undefined,
  still = false,
  onYes,
  onNo,
  children,
}: {
  isOpen: boolean;
  title: string;
  /** What happens. Not shown while nobody knows whether it has happened already. */
  text?: string | undefined;
  yes: string;
  /** Such as "Keep it". While nobody knows whether it is gone, it says "Not now" in place of that. */
  no: string;
  /** `main` for what can be undone, or only ends something. */
  look?: "danger" | "main";
  busy?: boolean;
  problem?: string | null;
  /** Only when nobody knows whether it worked. Then it is the first thing to do. */
  again?: AskAgain | undefined;
  /** Nobody knows whether it worked, also where there is nothing to look at again. */
  isUnsure?: boolean;
  still?: boolean;
  onYes: () => void;
  onNo: () => void;
  /** More than `text` about what happens, below it. */
  children?: ReactNode;
}) {
  const others = { look: "second", disabled: busy } as const;
  const foot = (
    <>
      {again ? (
        <>
          <Button label={again.label} busy={busy} onPress={again.onPress} />
          <Button {...others} label={yes} onPress={onYes} />
        </>
      ) : (
        <Button look={look} label={yes} busy={busy} onPress={onYes} />
      )}
      {/* What may be gone already can't be kept. */}
      <Button {...others} label={isUnsure ? t("en", "action.notNow") : no} onPress={onNo} />
    </>
  );
  return (
    <Sheet {...{ isOpen, title, busy, still, foot }} onClose={onNo}>
      {text && (!again || again.isStillThere) ? <Text>{text}</Text> : null}
      {children}
      <Problem text={problem} isUnsure={isUnsure} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  veil: { ...StyleSheet.absoluteFill, backgroundColor: colors.veil },
  all: { flex: 1, justifyContent: "flex-end" },
  beside: { ...StyleSheet.absoluteFill, minHeight: MIN_TARGET },
  sheet: {
    width: "100%",
    maxWidth: MOST_WIDE,
    alignSelf: "center",
    backgroundColor: colors.page,
    borderTopLeftRadius: corners.sheet,
    borderTopRightRadius: corners.sheet,
  },
  inside: { gap: space.s3, paddingTop: space.s6, paddingHorizontal: space.s5 },
  scrolls: { flexShrink: 1 },
  foot: { gap: space.s3, paddingTop: space.s2, paddingHorizontal: space.s5 },
});
