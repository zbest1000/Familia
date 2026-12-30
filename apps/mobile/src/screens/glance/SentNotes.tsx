import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { closeSaid, useOutbox, type OutboxView } from "../../lib/glance/outbox";
import { useLocale } from "../../lib/signed-in";
import { Button, Note, Text } from "../../ui";
import { clockInWords } from "../daily/words";

type ToSay = OutboxView["toSay"][number];

function inWords({ is, went, at }: ToSay, locale: string): string {
  if (is === "checkIn") {
    return t("en", went === "unknown" ? "phone.out.sent.checkIn.unsure" : "phone.out.sent.checkIn");
  }
  if (is === "undo") {
    return t("en", went === "unknown" ? "phone.out.sent.undo.unsure" : "phone.out.sent.undo");
  }
  if (went === "unknown") return t("en", "phone.out.sent.unsure");
  if (went === "already") return t("en", "phone.out.sent.already");
  if (went === "partly") {
    return at
      ? t("en", "phone.out.sent.partly", { time: clockInWords(locale, at) })
      : t("en", "phone.out.sent.partly.before");
  }
  return t("en", "phone.out.sent.refused");
}

/**
 * What became of what they pressed on their watch or said to Siri, for the page that it is about:
 * how many still wait, and what was not saved, until they close it. Nothing if there is nothing.
 */
export function SentNotes({ about }: { about: "doses" | "checkIns" }) {
  const locale = useLocale();
  const { waiting, toSay } = useOutbox();
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  const count = waiting[about];
  /** The same words only once, however many of them there are. */
  const said = new Map<string, string[]>();
  for (const one of toSay) {
    if ((one.is === "checkIn") !== (about === "checkIns")) continue;
    const text = inWords(one, locale);
    said.set(text, [...(said.get(text) ?? []), one.id]);
  }
  if (count === 0 && said.size === 0) return null;
  return (
    <View style={styles.all}>
      {count > 0 ? (
        <Note>
          <Text>{t("en", "phone.out.sent.waiting", { count })}</Text>
        </Note>
      ) : null}
      {[...said].map(([text, ids]) => (
        <Note key={text}>
          <View accessibilityLiveRegion="polite">
            <Text>{text}</Text>
          </View>
          <Button
            look="quiet"
            label={t("en", "phone.ui.close")}
            accessibilityHint={text}
            onPress={() => void closeSaid(ids)}
          />
        </Note>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: space.s3 } });
