import { t } from "@familia/copy";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { useGo } from "../../navigation/go";
import { Empty, Screen, WhenLoaded } from "../../ui";
import { Removal } from "../daily/Removal";
import { useSaved } from "../daily/use-saved";

import { draftOf, MeasurementForm } from "./MeasurementForm";

import type { ScreenProps } from "../../features/types";

const REMOVE = {
  open: "record.remove",
  title: "measurements.removeTitle",
  about: "record.removeAbout",
  yes: "record.removeYes",
  no: "record.removeNo",
  failed: "record.removeFailed",
  unsure: "record.removeUnsure",
  notYet: "record.removeNotYet",
  done: "left.removal.done",
  leftFailed: "left.removal.failed",
  leftUnsure: "left.removal.unsure",
} as const;

export function ChangeMeasurementScreen({ route }: ScreenProps<{ id: string }>) {
  const { id } = route.params;
  const go = useGo();
  const { all, forget } = useDrafts();
  const { values, busy = false } = all.get(draftOf(id)) ?? {};
  const one = useSaved(() => api.getMeasurement(id), t("en", "records.oneLoadFailed"));
  return (
    <Screen>
      <WhenLoaded of={one}>
        {(saved) => {
          const isGone = saved === "gone";
          if (isGone && values === undefined) return <Empty text={t("en", "record.notFound")} />;
          return (
            <>
              <MeasurementForm
                id={id}
                saved={isGone ? null : saved}
                learn={one.learn}
                onSaved={go.back}
              />
              {isGone ? null : (
                <Removal
                  words={REMOVE}
                  disabled={busy}
                  remove={() => api.deleteMeasurement(id)}
                  look={() => api.getMeasurement(id)}
                  onGone={() => {
                    forget(draftOf(id));
                    go.back();
                  }}
                />
              )}
            </>
          );
        }}
      </WhenLoaded>
    </Screen>
  );
}
