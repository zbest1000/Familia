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
import { Linking, StyleSheet, useWindowDimensions, View } from "react-native";

import { api } from "../lib/api";
import { keepNumber } from "../lib/one-line";
import { Button, Card, Heading, ICONS, Said, Text, useLargeText } from "../ui";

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

/** From this size of text on, a phone number may not have room in one line of a button. */
const VERY_LARGE = 1.45;
/** How wide one sign of a phone number is, a little more than measured. */
const SIGN = 8.2;
/** What the page and the card leave free at their sides. */
const SIDES = 4 * space.s4 + 2;

/**
 * Calls when it is pressed, or is only the text if it isn't clear what to dial. With very large text
 * the number has a line of its own above the button, so that it isn't torn apart.
 */
function Phone({ phone }: { phone: string }) {
  const [isStuck, setStuck] = useState(false);
  const isVeryLarge = useLargeText(VERY_LARGE);
  const { width, fontScale } = useWindowDimensions();
  const address = phoneLink(phone);
  const number = <Text>{keepNumber(phone, phone.length * SIGN * fontScale <= width - SIDES)}</Text>;
  if (!address) return number;
  const call = t("en", "phone.rec.call", { phone });
  return (
    <>
      {isVeryLarge ? number : null}
      <Button
        look="second"
        role="link"
        icon={ICONS.phone}
        label={isVeryLarge ? t("en", "phone.rec.callAlone") : call}
        accessibilityLabel={call}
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
