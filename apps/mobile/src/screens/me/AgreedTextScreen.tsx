import { LEGAL, t, type ConsentKind } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { useDates } from "../../lib/me/dates";
import { Note, Part, Screen, Text } from "../../ui";
import { SupportLink } from "../Support";

import type { ScreenProps } from "../../features/types";

/**
 * A text that people agree to, all of it. It is in the app, so it can be read without a connection.
 * `version` is the one that they agreed to, if it may be another one. Where someone is asked to
 * agree, leave it out: then this is the one.
 */
export function AgreedTextScreen({
  route: {
    params: { kind, version: agreed },
  },
}: ScreenProps<{ kind: ConsentKind; version?: string }>) {
  const { date } = useDates();
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  const { title, body, version, draft } = LEGAL[kind];
  return (
    <Screen title={title} parts>
      <View style={styles.text}>
        <Text variant="bodySmall" emphasis="secondary">
          {[
            t("en", "phone.acct.privacy.textOf", { date: date(version) }) + ".",
            draft && t("en", "legal.draft"),
          ]
            .filter(Boolean)
            .join(" ")}
        </Text>
        {agreed && agreed !== version ? (
          <Note>
            <Text>{t("en", "phone.agree.otherText", { date: date(agreed) })}</Text>
          </Note>
        ) : null}
        {body.map((paragraph) => (
          <Text key={paragraph}>{paragraph}</Text>
        ))}
      </View>
      <Part title={t("en", "support.title")}>
        <SupportLink />
      </Part>
    </Screen>
  );
}

const styles = StyleSheet.create({ text: { gap: space.s4 } });
