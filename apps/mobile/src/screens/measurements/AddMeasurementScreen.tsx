import { t } from "@familia/copy";
import { useState } from "react";
import { AccessibilityInfo } from "react-native";

import { inOneLine } from "../../lib/one-line";
import { sayNext } from "../../lib/say-next";
import { useGo } from "../../navigation/go";
import { Button, Saved, Screen, Text, useDayInWords } from "../../ui";

import { MeasurementForm } from "./MeasurementForm";
import { valueInWords } from "./words";

import type { ScreenProps } from "../../features/types";
import type { MeasurementKind } from "@familia/domain";
import type { MeasurementInput } from "@familia/sdk";

/**
 * `fromList`: they came from the measurements, which are below this screen and show the new one.
 * `kind`: the one that they looked at there.
 */
export function AddMeasurementScreen({
  route,
}: ScreenProps<{ fromList?: boolean; kind?: MeasurementKind }>) {
  const go = useGo();
  const [done, setDone] = useState<MeasurementInput | null>(null);
  const inWords = useDayInWords();
  const { fromList = false, kind } = route.params;
  const saidOf = ({ reading }: MeasurementInput) => t("en", `phone.num.saved.${reading.kind}`);
  function onSaved(sent: MeasurementInput | null) {
    // A new one is always sent.
    if (!sent) return go.back();
    if (fromList) {
      sayNext(saidOf(sent));
      return go.back();
    }
    AccessibilityInfo.announceForAccessibility(saidOf(sent));
    setDone(sent);
  }
  if (!done) return <MeasurementForm saved={null} kind={kind} onSaved={onSaved} />;
  return (
    // Another one than the form, so that it begins at the top. That it is saved is its title.
    <Screen key="done" head="own">
      <Saved text={saidOf(done)}>
        <Text emphasis="secondary">
          {inOneLine([valueInWords(done.reading), inWords(done.measuredOn)])}
        </Text>
        <Button label={t("en", "measurements.all")} onPress={() => go.to("Measurements")} />
        <Button look="quiet" label={t("en", "measurements.add")} onPress={() => setDone(null)} />
      </Saved>
    </Screen>
  );
}
