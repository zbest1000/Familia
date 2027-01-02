import { t } from "@familia/copy";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { linkOf } from "../../lib/family/family";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { Button, Screen, Text, WhenLoaded } from "../../ui";
import { QrCode } from "../me/QrCode";

import { OnlyWithFamilies } from "./parts";

import type { ScreenProps } from "../../features/types";

/** The code as wide as the phone, for someone who stands in front of it. */
export const FamilyCodeScreen = ({ route: { params } }: ScreenProps<{ id: string }>) => (
  <OnlyWithFamilies>
    <Code key={params.id} id={params.id} />
  </OnlyWithFamilies>
);

function Code({ id }: { id: string }) {
  const go = useGo();
  // It asks for the link itself: in the route, the secret could end up in a log.
  const loaded = useLoad(
    async () => {
      const family = (await api.listFamilies()).find((one) => one.id === id);
      return { name: family?.name, url: family?.isCreator ? (await linkOf(id))?.url : undefined };
    },
    t("en", "family.loadFailed"),
  );
  return (
    <Screen title={loaded.data?.name}>
      <WhenLoaded of={loaded}>
        {({ url }) =>
          url ? (
            <>
              <QrCode isLarge text={url} label={t("en", "family.link.code")} />
              <Text style={styles.centred}>{t("en", "phone.join.scanThis")}</Text>
            </>
          ) : (
            <Text>{t("en", "family.link.ended")}</Text>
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
