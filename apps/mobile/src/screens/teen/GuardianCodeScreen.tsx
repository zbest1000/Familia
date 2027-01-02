import { t } from "@familia/copy";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { Button, Screen, Text, WhenLoaded } from "../../ui";
import { QrCode } from "../me/QrCode";

/** The code as wide as the phone, for a parent or guardian who stands in front of it. */
export function GuardianCodeScreen() {
  const go = useGo();
  // It asks for the link itself: in the route, the secret could end up in a log.
  const loaded = useLoad(
    async () => ({ link: await api.guardianLink() }),
    t("en", "teen.wait.loadFailed"),
  );
  return (
    <Screen>
      <WhenLoaded of={loaded}>
        {({ link }) =>
          link ? (
            <>
              <QrCode isLarge text={link.url} label={t("en", "teen.link.code")} />
              <Text style={styles.centred}>{t("en", "phone.join.scanThis")}</Text>
            </>
          ) : (
            <Text>{t("en", "teen.link.ended")}</Text>
          )
        }
      </WhenLoaded>
      <View style={styles.middle}>
        <Button look="second" label={t("en", "family.link.close")} onPress={go.back} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  middle: { flexDirection: "row", justifyContent: "center" },
});
