import { t } from "@familia/copy";
import { RECORD_KINDS, shownName } from "@familia/domain";
import { useIsFocused } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { doseOf, t } from "@familia/copy";
import { isCurrent, isSensitive, recordMarks } from "@familia/domain";
import { isTeen } from "@familia/sdk";
import { color, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { entriesOf, entryAt, features } from "../features";
import { EntryRows } from "../features/EntryRows";
import { api } from "../lib/api";
import { countInWords, loadLists } from "../lib/my-health";
import { useMe } from "../lib/signed-in";
import { useGo } from "../navigation/go";
import {
  Button,
  Heading,
  isDarkSky,
  LoadFailed,
  Rows,
  Row,
  Screen,
  Sky,
  Text,
  timeAt,
  useLoad,
} from "../ui";
import { looks } from "../ui/looks";

import { SignOutButton } from "./SignOutButton";

/** What each kind of record is, on Home and in Records. Only how many: others can see it. */
const KINDS = RECORD_KINDS.map((kind) => ({ kind, entry: entryAt("records", kind) }));

/** What features show on Home besides. */
const CARDS = features.flatMap(({ key, HomeCard }) => (HomeCard ? [{ key, HomeCard }] : []));

export function HomeScreen() {
  const me = useMe();
  const go = useGo();
  const isHere = useIsFocused();
  const lists = useLoad(loadLists, t("en", "home.loadFailed"));
  // Me always has the questions, so if this can't be loaded, nothing is said.
  const profile = useLoad(() => api.getHealthProfile());

  const time = timeAt(new Date().getHours());
  return (
    <Screen
      is="tab"
      top={
        <Sky time={time}>
          <Heading level={1} style={looks.light}>
            {t("en", "home.hello", { name: shownName(me.firstName) })}
          </Heading>
          <Text style={looks.light}>{t("en", "home.checkIn")}</Text>
          <Text style={looks.light}>{t("en", "home.checkInIntro")}</Text>
          <Button
            look="light"
            label={t("en", "home.startCheckIn")}
            onPress={() => go.open(entryAt("add", "checkIns"))}
          />
        </Sky>
      }
    >
      {isHere ? <StatusBar style={isDarkSky(time) ? "light" : "dark"} /> : null}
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

      {CARDS.map(({ key, HomeCard }) => (
        <HomeCard key={key} />
      ))}
      {entriesOf("home").map((entries) => (
        <EntryRows key={entries[0]?.key} entries={entries} />
      ))}

      <Heading>{t("en", "home.myHealth")}</Heading>
      <Text emphasis="secondary">{t("en", "home.intro")}</Text>
      {lists.failed ? (
        <LoadFailed message={lists.failed} onRetry={() => void lists.reload()} />
      ) : null}
      <EntryRows
        entries={KINDS.map(({ entry }) => entry)}
        noteOf={({ key }) => {
          if (lists.failed) return undefined;
          const kind = RECORD_KINDS.find((one) => one === key);
          return lists.data && kind
            ? // eslint-disable-next-line security/detect-object-injection -- one of six names
              countInWords(kind, lists.data[kind], profile.data)
            : t("en", "state.loading");
        }}
      />

      <EntryRows entries={[entryAt("me", "emergency")]} />

      {me.familyEnabled ? (
        <>
          <Heading>{t("en", "nav.family")}</Heading>
          <Rows>
            <Row
              title={t("en", "home.openFamily")}
              note={t("en", "home.family")}
              onPress={() => go.to("Family")}
            />
          </Rows>
        </>
      ) : null}

      <SignOutButton />
    </Screen>
  );
}
