// What a screen shows while it loads, when that failed, and when there is nothing.

import { t } from "@familia/copy";
import { ink, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { Button } from "./Button";
import { looks } from "./looks";

import type { Loaded } from "../lib/use-load";
import type { ReactNode } from "react";

export function Loading() {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={ink[900]} accessibilityLabel={t("en", "state.loading")} />
    </View>
  );
}

/** In place of what could not be loaded, so that it can't look as if there is nothing. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card style={styles.card}>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Text>{message}</Text>
      </View>
      <Button look="second" label={t("en", "page.tryAgain")} onPress={onRetry} />
    </Card>
  );
}

/** When there is nothing, and we know that. `children` is what they can do, such as a button. */
export function Empty({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <Card style={styles.card}>
      <Text emphasis="secondary">{text}</Text>
      {children}
    </Card>
  );
}

/** One of the first two, or what was loaded: `<WhenLoaded of={useLoad(...)}>{(data) => …}`. */
export function WhenLoaded<T>({
  of: { data, failed, reload },
  children,
}: {
  of: Loaded<T>;
  children: (data: T) => ReactNode;
}) {
  if (failed) return <LoadFailed message={failed} onRetry={() => void reload()} />;
  return data === null ? <Loading /> : <>{children(data)}</>;
}

/** What went wrong with a whole form, near its button. Nothing if there is no text. */
export function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <View accessibilityRole="alert">
      <Text style={looks.problem}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flexGrow: 1, minHeight: 120, justifyContent: "center", alignItems: "center" },
  card: { gap: space.s3 },
});
