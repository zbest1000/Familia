// Records, Add and Me: every area that the website has there. See features/.

import { t } from "@familia/copy";
import { Text } from "@familia/ui-mobile";
import { View } from "react-native";

import { entriesOf, type Place } from "../features";
import { EntryRows } from "../features/EntryRows";
import { SUPPORT_EMAIL, writeToSupport } from "../lib/website";
import { Button } from "../ui/Button";
import { Heading } from "../ui/Heading";
import { Screen } from "../ui/Screen";

import { SignOutButton } from "./SignOutButton";

function Lists({ place }: { place: Place }) {
  const groups = entriesOf(place);
  return (
    <>
      {groups.map((entries) => (
        <EntryRows key={entries[0]?.key} entries={entries} />
      ))}
      {groups.flat().some(({ opens }) => "page" in opens) ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "phone.onWebsite.about")}
        </Text>
      ) : null}
    </>
  );
}

export function RecordsScreen() {
  return (
    <Screen is="tab" title={t("en", "nav.records")} intro={t("en", "records.intro")}>
      <Lists place="records" />
    </Screen>
  );
}

export function AddScreen() {
  return (
    <Screen is="tab" title={t("en", "nav.add")} intro={t("en", "add.intro")}>
      <Lists place="add" />
    </Screen>
  );
}

export function MeScreen() {
  return (
    <Screen is="tab" title={t("en", "nav.me")}>
      <Lists place="me" />
      {SUPPORT_EMAIL ? (
        <View>
          <Heading>{t("en", "support.title")}</Heading>
          <Text>{t("en", "support.write")}</Text>
          <Button
            look="quiet"
            role="link"
            label={SUPPORT_EMAIL}
            onPress={() => void writeToSupport()}
          />
        </View>
      ) : null}
      <SignOutButton />
    </Screen>
  );
}
