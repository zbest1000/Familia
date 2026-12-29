import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useRef } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useGo } from "../../navigation/go";
import { Button, Heading, SkyStrip, Text, useTimeOfDay } from "../../ui";
import { useSaved } from "../daily/use-saved";

import { inShort } from "./answers";

import type { CheckIn } from "@familia/domain";

/** After a check-in: that it is saved, and what they said. No praise, and nothing about what it means. */
export function SavedCheckIn({ saved, fromList }: { saved: CheckIn; fromList: boolean }) {
  const go = useGo();
  const time = useTimeOfDay();
  // They can correct it from here, or delete it in the list, and then come back.
  const isNew = useRef(true);
  const { data, failed, isOld } = useSaved(async () => {
    if (!isNew.current) return api.getCheckIn(saved.id);
    isNew.current = false;
    return saved;
  }, "");
  const now = data ?? saved;
  const isGone = now === "gone";
  const answers = isGone ? null : inShort(now).split("\n").join(" · ");
  return (
    <>
      <SkyStrip time={time} />
      <View style={styles.words}>
        <Heading level={1}>{t("en", isGone ? "journal.one.notFound" : "checkin.saved")}</Heading>
        {answers ? <Text emphasis="secondary">{answers}</Text> : null}
        {/* They may have corrected it since. An empty `failed` is one too. */}
        {answers && (isOld || failed !== null) ? (
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "phone.ui.maybeOld")}
          </Text>
        ) : null}
      </View>
      <View style={styles.next}>
        <Button
          label={t("en", "phone.day.done")}
          // To where they came from: the list, or the day.
          onPress={() => (fromList ? go.back() : go.to("Home"))}
        />
        {isGone ? null : (
          <Button
            look="quiet"
            label={t("en", "phone.day.correct")}
            onPress={() => go.to("CorrectCheckIn", { id: saved.id })}
          />
        )}
        {fromList ? null : (
          <Button
            look="quiet"
            label={t("en", "journal.title")}
            onPress={() => go.to("PastCheckIns")}
          />
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  words: { gap: space.s2, paddingTop: space.s2 },
  next: { gap: space.s2, paddingTop: space.s2 },
});
