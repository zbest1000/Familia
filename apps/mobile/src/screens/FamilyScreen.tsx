import { t } from "@familia/copy";

import { openWebsite } from "../lib/website";
import { Button, Screen } from "../ui";

/** The family itself is only on the website for now. */
export function FamilyScreen() {
  return (
    <Screen is="tab" kind="family" title={t("en", "nav.family")} intro={t("en", "family.intro")}>
      <Button
        role="link"
        label={t("en", "phone.home.family.open")}
        accessibilityHint={t("en", "phone.onWebsite.hint")}
        onPress={() => void openWebsite("/family")}
      />
    </Screen>
  );
}
