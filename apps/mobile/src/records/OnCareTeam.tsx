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
import { Linking, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { keepNumber } from "../lib/one-line";
import { CallPhone, Card, Heading, PhoneNumber, Said, Text } from "../ui";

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
      {named.map(({ id, name, role, phone }) => (
        <View key={id} style={styles.one}>
          <View>
            <Text strong>{name}</Text>
            {role ? (
              <Text variant="bodySmall" emphasis="secondary">
                {role}
              </Text>
            ) : null}
          </View>
          {phone ? <Phone phone={phone} /> : null}
        </View>
      ))}
    </Card>
  );
}

/** Calls when it is pressed, or is only the number if it isn't clear what to dial. */
function Phone({ phone }: { phone: string }) {
  const [isStuck, setStuck] = useState(false);
  const address = phoneLink(phone);
  if (!address) return <PhoneNumber phone={phone} />;
  return (
    <>
      <CallPhone
        phone={phone}
        onPress={() => {
          setStuck(false);
          // A tablet may have nothing to call with.
          Linking.openURL(address).catch(() => setStuck(true));
        }}
      />
      <Said text={isStuck ? keepNumber(t("en", "phone.rec.notCalled", { phone })) : null} />
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s4 }, one: { gap: space.s2 } });
