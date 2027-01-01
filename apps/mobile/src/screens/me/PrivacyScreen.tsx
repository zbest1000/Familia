import { LEGAL, t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { useDates } from "../../lib/me/dates";
import { useMe } from "../../lib/signed-in";
import { openWebsite } from "../../lib/website";
import { Button, Fact, Facts, Screen, Text } from "../../ui";

/** The texts that they agreed to. Withdrawing one is a big step, with its own page on the website. */
export function PrivacyScreen() {
  const { consents } = useMe();
  const { day, date } = useDates();
  const agreed = (["terms", "health_data", "family_name_age"] as const).flatMap((kind) => {
    // The last one that counts.
    const consent = consents.filter((one) => one.kind === kind && !one.withdrawnAt).at(-1);
    return consent ? [consent] : [];
  });
  return (
    <Screen intro={t("en", "phone.acct.privacy")} parts>
      <Facts>
        {/* A version is the day of its text, with "-2" at the end for a second one: see legal.ts. */}
        {agreed.map(({ kind, acceptedAt, version }) => (
          <Fact
            key={kind}
            // eslint-disable-next-line security/detect-object-injection -- one of three names
            name={LEGAL[kind].title}
            value={day(acceptedAt)}
            about={t("en", "phone.acct.privacy.textOf", { date: date(version) })}
          />
        ))}
      </Facts>
      <View style={styles.website}>
        <Text>{t("en", "phone.privacy.website")}</Text>
        <Button
          look="second"
          role="link"
          label={t("en", "phone.manageOnWebsite")}
          onPress={() => void openWebsite("/me/privacy")}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ website: { gap: space.s3 } });
