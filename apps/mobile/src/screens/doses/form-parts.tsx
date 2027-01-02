// What the pages for dose times and for a refill share.

import { t, type CopyKey } from "@familia/copy";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { useCallback, type ReactNode } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { sayNext } from "../../lib/say-next";
import { useLocale } from "../../lib/signed-in";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Empty, Screen, Text, useLoad, WhenLoaded } from "../../ui";
import { AskQuietly } from "../me/care-parts";

import { shownIn, zoneHere } from "./words";

import type { DayMedication } from "@familia/domain";

/** Loads the medication that the page is about. Only for one that they take now. */
export function OfMedication({
  id,
  children,
}: {
  id: string;
  children: (medication: DayMedication) => ReactNode;
}) {
  const loaded = useLoad(() => api.getMedicationDay(zoneHere()), t("en", "phone.home.dosesFailed"));
  const medication = loaded.data?.medications.find((one) => one.id === id && one.isCurrent);
  if (medication) return children(medication);
  return (
    <Screen head="compact">
      <WhenLoaded of={loaded}>{() => <Empty text={t("en", "doses.set.gone")} />}</WhenLoaded>
    </Screen>
  );
}

/** Which one it is, and what is set. A sensitive one has no name here either. */
export function WhatIsSet({ medication, set }: { medication: DayMedication; set: string | null }) {
  const { name, about } = shownIn(medication, useLocale());
  return (
    <View accessible>
      <Text variant="h3">{name}</Text>
      {about ? <Text emphasis="secondary">{about}</Text> : null}
      {set ? <Text strong>{set}</Text> : null}
    </View>
  );
}

export function explainDoses(err: unknown): string {
  if (isNotFound(err)) return t("en", "doses.set.gone");
  return whyNotSurelySaved(err, {
    failed: t("en", "doses.failed"),
    unsure: t("en", "doses.unsure"),
  });
}

/** Back to the page before, which says what was done. */
export function useDone(): (said: CopyKey) => void {
  const go = useGo();
  return useCallback(
    (said) => {
      sayNext(t("en", said));
      go.back();
    },
    [go],
  );
}

/** Removes what is set, after asking. */
export function RemoveSet({
  label,
  title,
  text,
  disabled,
  onYes,
}: {
  label: CopyKey;
  title: CopyKey;
  text: CopyKey;
  disabled: boolean;
  onYes: () => Promise<void>;
}) {
  const go = useGo();
  return (
    <AskQuietly
      open={t("en", label)}
      label={t("en", label)}
      title={t("en", title)}
      text={t("en", text)}
      yes={t("en", label)}
      no={t("en", "phone.doses.remove.no")}
      disabled={disabled}
      why={explainDoses}
      again={(err) =>
        mayHaveWorked(err) ? { label: t("en", "record.lookAgain"), onPress: go.back } : undefined
      }
      onYes={onYes}
    />
  );
}
