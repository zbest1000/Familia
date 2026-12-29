import { LEGAL, t } from "@familia/copy";
import { Text } from "@familia/ui-mobile";

import { useDates } from "../../lib/me/dates";
import { useMe } from "../../lib/signed-in";
import { openWebsite } from "../../lib/website";
import { Button, Screen } from "../../ui";

import { Part } from "./parts";

/** The texts that they agreed to. Withdrawing one is a big step, with its own page on the website. */
export function PrivacyScreen() {
  const { consents } = useMe();
  const { day } = useDates();
  const agreed = (["terms", "health_data", "family_name_age"] as const).flatMap((kind) => {
    // The last one that counts.
    const consent = consents.filter((one) => one.kind === kind && !one.withdrawnAt).at(-1);
    return consent ? [consent] : [];
  });
  return (
    <Screen intro={t("en", "privacy.intro")}>
      {agreed.map(({ kind, acceptedAt, version }) => (
        // eslint-disable-next-line security/detect-object-injection -- one of three names
        <Part key={kind} title={LEGAL[kind].title}>
          <Text>{t("en", "privacy.agreed", { date: day(acceptedAt) })}</Text>
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "legal.version", { version })}
          </Text>
        </Part>
      ))}
      <Text>{t("en", "phone.privacy.website")}</Text>
      <Button
        look="second"
        role="link"
        label={t("en", "phone.manageOnWebsite")}
        onPress={() => void openWebsite("/me/privacy")}
      />
    </Screen>
  );
}
