import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet } from "react-native";

import { Button, Card, Heading, Text } from "../ui";

/** In place of something sensitive: what kind it is, when it was added, and the way to see it. */
export function Cover({
  title,
  about,
  addedOn,
  onShow,
}: {
  title: CopyKey;
  about: CopyKey;
  /** Null if it was removed. */
  addedOn: string | null;
  onShow: () => void;
}) {
  return (
    <Card style={styles.card}>
      <Heading>{t("en", title)}</Heading>
      {addedOn ? (
        <Text variant="bodySmall">{t("en", "records.addedOn", { date: addedOn })}</Text>
      ) : null}
      <Text>{t("en", about)}</Text>
      <Button
        label={t("en", "phone.records.show")}
        accessibilityLabel={`${t("en", "phone.records.show")}, ${t("en", title)}`}
        onPress={onShow}
      />
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s3 } });
