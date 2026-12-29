import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  type Text as RNText,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import { notice, type Notice } from "../lib/notice";

import { Button } from "./Button";
import { colors, MOST_WIDE } from "./looks";
import { readFrom } from "./page";

/**
 * Shows what `notice.show` says, in a quiet card below whatever is there. Once, around all of the
 * app. The app gets lower meanwhile, so nothing of it is covered, such as a number to call. It asks
 * nothing, so it is no sheet, and it stays until they close it.
 */
export function Notices({ children }: { children?: ReactNode }) {
  const now = useSyncExternalStore(notice.subscribe, notice.now);
  const insets = useSafeAreaInsets();
  // Only what is at the lower edge of the phone has to keep clear of it.
  const inside = useMemo(() => (now ? { ...insets, bottom: 0 } : insets), [insets, now]);
  return (
    <View style={styles.all}>
      <SafeAreaInsetsContext.Provider value={inside}>
        <View style={styles.all}>{children}</View>
      </SafeAreaInsetsContext.Provider>
      {now ? <Told now={now} /> : null}
    </View>
  );
}

function Told({ now }: { now: Notice }) {
  const { title, text } = now;
  const { height } = useWindowDimensions();
  const { bottom, left, right } = useSafeAreaInsets();
  const heading = useRef<RNText>(null);
  useEffect(() => {
    // It would hide the card.
    Keyboard.dismiss();
    readFrom(heading);
  }, [now]);
  return (
    <View
      style={[
        styles.edge,
        {
          paddingBottom: bottom + space.s3,
          paddingLeft: left + space.s4,
          paddingRight: right + space.s4,
        },
      ]}
    >
      <Card tone="soft" style={{ ...styles.card, maxHeight: height / 2 }}>
        <ScrollView
          alwaysBounceVertical={false}
          style={styles.scrolls}
          contentContainerStyle={styles.words}
        >
          <Text ref={heading} strong accessibilityRole="header">
            {title}
          </Text>
          {text ? <Text>{text}</Text> : null}
        </ScrollView>
        <Button look="second" compact label={t("en", "phone.ui.close")} onPress={notice.close} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flex: 1 },
  edge: {
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    backgroundColor: colors.page,
    paddingTop: space.s3,
  },
  card: {
    width: "100%",
    maxWidth: MOST_WIDE - 2 * space.s4,
    alignSelf: "center",
    gap: space.s3,
  },
  scrolls: { flexGrow: 0, flexShrink: 1 },
  words: { gap: space.s1 },
});
