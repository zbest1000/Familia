import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { Button, Heading, KindIcon, Text } from "../ui";

/**
 * In place of a page or a form about something sensitive: what kind it is, when it was added, and
 * the way to see it. It is the title of the page too, so give that `head="own"`.
 */
export function Cover({
  title,
  about,
  addedOn,
  onShow,
}: {
  title: CopyKey;
  about: CopyKey;
  /** Null if it was removed, or is not saved yet. */
  addedOn: string | null;
  onShow: () => void;
}) {
  return (
    <View style={styles.cover}>
      <KindIcon kind="covered" size={64} />
      <View style={styles.words}>
        <Heading level={1}>{t("en", title)}</Heading>
        {addedOn ? (
          <Text emphasis="secondary">{t("en", "records.addedOn", { date: addedOn })}</Text>
        ) : null}
      </View>
      <Text>{t("en", about)}</Text>
      <Button
        label={t("en", "phone.records.show")}
        accessibilityLabel={`${t("en", "phone.records.show")}, ${t("en", title)}`}
        onPress={onShow}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { gap: space.s5, paddingTop: space.s4 },
  words: { gap: space.s1 },
});
