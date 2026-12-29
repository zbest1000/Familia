import { doseOf, t } from "@familia/copy";
import { isCurrent, isSensitive, recordMarks } from "@familia/domain";
import { isTeen } from "@familia/sdk";
import { color, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { whyFailed } from "../lib/why-failed";

import { SignOutButton } from "./SignOutButton";

import type { Medication } from "@familia/domain";

/** How many are named here. The website has them all. */
const MOST_NAMED = 5;

export function HomeScreen() {
  const [me, setMe] = useState<Awaited<ReturnType<typeof api.me>> | null>(null);
  const [meds, setMeds] = useState<Medication[] | null>(null);
  /** What to say if they could not be loaded. */
  const [failed, setFailed] = useState<string | null>(null);

  // The questions, by number. Answers can overtake each other, and only the last one counts.
  const asked = useRef(0);
  /** `quietly`: what is shown stays if there is no answer. */
  const load = useCallback(async (quietly = false) => {
    const mine = ++asked.current;
    if (!quietly) setFailed(null);
    try {
      const [u, m] = await Promise.all([api.me(), api.listMedications()]);
      if (mine !== asked.current) return;
      setMe(u);
      setMeds(m);
      setFailed(null);
    } catch (err) {
      if (mine === asked.current && !quietly) {
        setFailed(whyFailed(err, t("en", "home.loadFailed")));
      }
    }
  }, []);

  useEffect(() => {
    void load();
    // They change their medicines on the website, and come back here.
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(true);
    });
    return () => {
      front.remove();
      asked.current++;
    };
  }, [load]);

  if (!meds && !failed) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: color.light.surface0,
        }}
      >
        <ActivityIndicator accessibilityLabel={t("en", "state.loading")} />
      </View>
    );
  }

  // Null if they couldn't be loaded, which must not look like an empty list.
  const activeMeds = meds?.filter(isCurrent);
  // Someone may see the screen, so sensitive ones are only counted, like those without room.
  const named = activeMeds?.filter((m) => !isSensitive(m)).slice(0, MOST_NAMED) ?? [];
  const unnamed = (activeMeds?.length ?? 0) - named.length;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.light.surface0 }}
      contentContainerStyle={styles.container}
    >
      <View
        style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}
      >
        <Text variant="h1">
          {me ? t("en", "home.hello", { name: me.firstName }) : t("en", "nav.home")}
        </Text>
        <SignOutButton />
      </View>
      <Text emphasis="secondary" style={{ marginTop: space.s2 }}>
        {t("en", me && isTeen(me) ? "teen.home.intro" : "home.intro")}
      </Text>

      {failed ? (
        <Card style={{ marginTop: space.s5 }}>
          <Text emphasis="secondary">{failed}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void load()}
            style={{ marginTop: space.s3 }}
          >
            <Text style={{ textDecorationLine: "underline" }}>{t("en", "page.tryAgain")}</Text>
          </Pressable>
        </Card>
      ) : null}

      <View style={{ height: space.s5 }} />

      <Card style={{ marginBottom: space.s3 }}>
        <Text variant="h3">{t("en", "home.checkIn")}</Text>
        <Text emphasis="secondary" style={{ marginTop: space.s1 }}>
          {t("en", "home.checkInOnPhone")}
        </Text>
      </Card>

      {activeMeds ? (
        <Card style={{ marginBottom: space.s3 }}>
          <Text variant="h3">{t("en", "home.medications", { count: activeMeds.length })}</Text>
          {activeMeds.length === 0 ? (
            <Text emphasis="secondary" style={{ marginTop: space.s1 }}>
              {t("en", "home.noMedicationsOnPhone")}
            </Text>
          ) : (
            <View style={{ marginTop: space.s2 }}>
              {named.map((m) => (
                <Text key={m.id} variant="bodySmall" style={{ marginTop: space.s1 }}>
                  • {m.name}
                  {doseOf(m) ? `  ·  ${doseOf(m)}` : ""}
                  {marksOf(m)}
                </Text>
              ))}
              {unnamed > 0 ? (
                <Text variant="bodySmall" emphasis="secondary" style={{ marginTop: space.s1 }}>
                  {named.length > 0
                    ? t("en", "home.moreMedicationsOnPhone", { count: unnamed })
                    : t("en", "home.medicationsOnPhone")}
                </Text>
              ) : null}
            </View>
          )}
        </Card>
      ) : null}

      {me?.familyEnabled ? (
        <Card style={{ marginBottom: space.s3 }}>
          <Text variant="h3">{t("en", "home.alerts")}</Text>
          <Text emphasis="secondary" style={{ marginTop: space.s1 }}>
            {t("en", "home.alertsOnPhone")}
          </Text>
        </Card>
      ) : null}
    </ScrollView>
  );
}

/** What to know about a medicine before relying on it, as on the web. */
function marksOf(medication: Medication): string {
  const marks = recordMarks(medication).map((mark) =>
    mark === "reportedByPatient" ? "reportedByYou" : mark,
  );
  return [...(medication.status === "paused" ? ["status.paused" as const] : []), ...marks]
    .map((mark) => `  ·  ${t("en", `record.${mark}`)}`)
    .join("");
}

const styles = StyleSheet.create({
  container: {
    padding: space.s4,
  },
});
