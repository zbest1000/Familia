import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet } from "react-native";

import { useGo } from "../../navigation/go";
import { Button, Card, Heading, Screen, Text } from "../../ui";

import { MeasurementForm } from "./MeasurementForm";

import type { ScreenProps } from "../../features/types";

/** `fromList`: they came from the measurements, which are below this screen and show the new one. */
export function AddMeasurementScreen({ route }: ScreenProps<{ fromList?: boolean }>) {
  const go = useGo();
  const [done, setDone] = useState(false);
  if (!done) {
    return (
      <Screen>
        <MeasurementForm
          saved={null}
          onSaved={() => (route.params.fromList ? go.back() : setDone(true))}
        />
      </Screen>
    );
  }
  return (
    <Screen>
      <Heading>{t("en", "checkin.savedTitle")}</Heading>
      <Card style={styles.card}>
        <Text emphasis="secondary">{t("en", "phone.measurements.saved")}</Text>
        <Button label={t("en", "measurements.all")} onPress={() => go.to("Measurements")} />
        <Button look="second" label={t("en", "measurements.add")} onPress={() => setDone(false)} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s4 } });
