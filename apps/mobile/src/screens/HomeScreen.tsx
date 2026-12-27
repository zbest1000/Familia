import { doseOf, t } from "@familia/copy";
import { isCurrent, recordMarks } from "@familia/domain";
import { color, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { api, clearSession } from "../lib/api";
import { signOutAndTell } from "../lib/sign-out";
import { whyFailed } from "../lib/why-failed";

import type { Medication } from "@familia/domain";

export function HomeScreen() {
  const [me, setMe] = useState<Awaited<ReturnType<typeof api.me>> | null>(null);
  const [meds, setMeds] = useState<Medication[] | null>(null);
  /** What to say if they could not be loaded. */
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => void load(), []);

  async function load() {
    setFailed(null);
    try {
      const [u, m] = await Promise.all([api.me(), api.listMedications()]);
      setMe(u);
      setMeds(m);
    } catch (err) {
      const status = (err as { response?: { status?: number } } | undefined)?.response?.status;
      if (status === 401) {
        await clearSession();
        return;
      }
      setFailed(whyFailed(err, t("en", "home.loadFailed")));
    }
  }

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
        <ActivityIndicator />
      </View>
    );
  }

  // Null if they couldn't be loaded, which must not look like an empty list.
  const activeMeds = meds?.filter(isCurrent);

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
        <Pressable accessibilityRole="button" onPress={() => void signOutAndTell()}>
          <Text emphasis="secondary" style={{ textDecorationLine: "underline" }}>
            {t("en", "action.signOut")}
          </Text>
        </Pressable>
      </View>
      <Text emphasis="secondary" style={{ marginTop: space.s2 }}>
        {t("en", "home.intro")}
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
              {activeMeds.slice(0, 5).map((m) => (
                <Text key={m.id} variant="bodySmall" style={{ marginTop: space.s1 }}>
                  • {m.name}
                  {doseOf(m) ? `  ·  ${doseOf(m)}` : ""}
                  {marksOf(m)}
                </Text>
              ))}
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
  return recordMarks(medication)
    .map((mark) => (mark === "reportedByPatient" ? "reportedByYou" : mark))
    .map((mark) => `  ·  ${t("en", `record.${mark}`)}`)
    .join("");
}

const styles = StyleSheet.create({
  container: {
    padding: space.s4,
  },
});
