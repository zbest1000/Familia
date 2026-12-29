import { t } from "@familia/copy";
import {
  careTeamNamesIn,
  namesMember,
  phoneLink,
  type CareTeamMember,
  type RecordKind,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { useEffect, useState } from "react";
import { Alert, Linking, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { Button, Card, Heading, Text } from "../ui";

/**
 * On a visit or a medication: those of the care team whom it names, with their phone numbers.
 * Nothing if there are none, or if they can't be loaded: the record has the name.
 */
export function OnCareTeam({ kind, record }: { kind: RecordKind; record: object }) {
  const [team, setTeam] = useState<CareTeamMember[]>([]);
  const hasNames = careTeamNamesIn(kind, record).length > 0;
  useEffect(() => {
    if (!hasNames) return;
    let isHere = true;
    api.listCareTeam().then(
      (all) => isHere && setTeam(all),
      () => undefined,
    );
    return () => {
      isHere = false;
    };
  }, [hasNames]);

  const named = team.filter((member) => namesMember(kind, record, member));
  if (named.length === 0) return null;
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "careTeam.onIt")}</Heading>
      {named.map(({ id, name, phone }) => (
        <View key={id}>
          <Text>{name}</Text>
          {phone ? <Phone phone={phone} /> : null}
        </View>
      ))}
    </Card>
  );
}

/** Calls when it is tapped, or is only the text if it isn't clear what to dial. */
function Phone({ phone }: { phone: string }) {
  const address = phoneLink(phone);
  if (!address) return <Text>{phone}</Text>;
  return (
    <Button
      look="quiet"
      role="link"
      label={t("en", "careTeam.phone.call", { phone })}
      onPress={() => {
        // A tablet may have nothing to call with.
        Linking.openURL(address).catch(() => Alert.alert(t("en", "phone.notOpened"), phone));
      }}
    />
  );
}

const styles = StyleSheet.create({ card: { gap: space.s2 } });
