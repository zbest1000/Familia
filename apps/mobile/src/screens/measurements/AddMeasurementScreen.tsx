import { t } from "@familia/copy";
import { useState } from "react";
import { AccessibilityInfo } from "react-native";

import { useGo } from "../../navigation/go";
import { Button, Saved, Screen } from "../../ui";

import { MeasurementForm } from "./MeasurementForm";

import type { ScreenProps } from "../../features/types";
import type { MeasurementKind } from "@familia/domain";

/**
 * `fromList`: they came from the measurements, which are below this screen and show the new one.
 * `kind`: the one that they looked at there.
 */
export function AddMeasurementScreen({
  route,
}: ScreenProps<{ fromList?: boolean; kind?: MeasurementKind }>) {
  const go = useGo();
  const [done, setDone] = useState(false);
  const { fromList = false, kind } = route.params;
  function onSaved() {
    AccessibilityInfo.announceForAccessibility(t("en", "phone.measurements.saved"));
    if (fromList) go.back();
    else setDone(true);
  }
  if (!done) return <MeasurementForm saved={null} kind={kind} onSaved={onSaved} />;
  return (
    <Screen head="compact">
      <Saved text={t("en", "phone.measurements.saved")}>
        <Button label={t("en", "measurements.all")} onPress={() => go.to("Measurements")} />
        <Button look="quiet" label={t("en", "measurements.add")} onPress={() => setDone(false)} />
      </Saved>
    </Screen>
  );
}
