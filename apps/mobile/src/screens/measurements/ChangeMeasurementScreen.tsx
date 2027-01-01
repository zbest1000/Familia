import { t } from "@familia/copy";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { sayNext } from "../../lib/say-next";
import { useGo } from "../../navigation/go";
import { Removal } from "../../records/Removal";
import { Empty, Screen, WhenLoaded } from "../../ui";
import { useSaved } from "../daily/use-saved";

import { draftOf, MeasurementForm } from "./MeasurementForm";

import type { ScreenProps } from "../../features/types";

export function ChangeMeasurementScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const go = useGo();
  const { all, forget } = useDrafts();
  const { values, busy = false } = all.get(draftOf(id)) ?? {};
  const one = useSaved(() => api.getMeasurement(id), t("en", "records.oneLoadFailed"));
  // That it can't be loaded, or that what is here may be old.
  const state = <WhenLoaded of={one}>{() => null}</WhenLoaded>;
  if (one.data === null) return <Screen head="compact">{state}</Screen>;
  const isGone = one.data === "gone";
  if (isGone && values === undefined) {
    return (
      <Screen head="compact">
        <Empty kind="measurements" text={t("en", "record.notFound")} />
      </Screen>
    );
  }
  return (
    <MeasurementForm
      id={id}
      saved={one.data === "gone" ? null : one.data}
      learn={one.learn}
      onSaved={(sent) => {
        if (sent) sayNext(t("en", `phone.num.saved.${sent.reading.kind}`));
        go.back();
      }}
      above={state}
      below={
        isGone ? null : (
          <Removal
            words={{ title: "measurements.removeTitle" }}
            disabled={busy}
            remove={() => api.deleteMeasurement(id)}
            look={() => api.getMeasurement(id)}
            forget={() => forget(draftOf(id))}
            onGone={go.back}
          />
        )
      }
    />
  );
}
