import { t } from "@familia/copy";

import { openWebsite } from "../lib/website";
import { Button } from "../ui/Button";
import { Screen } from "../ui/Screen";
import { Empty } from "../ui/states";

export function FamilyScreen() {
  return (
    <Screen is="tab" title={t("en", "nav.family")}>
      <Empty text={t("en", "family.onPhone")}>
        <Button
          role="link"
          label={t("en", "phone.openWebsite")}
          onPress={() => void openWebsite("/family")}
        />
      </Empty>
    </Screen>
  );
}
