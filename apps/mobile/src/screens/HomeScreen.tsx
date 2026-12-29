import { t } from "@familia/copy";
import { RECORD_KINDS, shownName } from "@familia/domain";
import { isTeen } from "@familia/sdk";
import { useIsFocused } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { entriesOf, entryAt, features } from "../features";
import { EntryRows } from "../features/EntryRows";
import { api } from "../lib/api";
import { countInWords, loadLists } from "../lib/my-health";
import { useMe } from "../lib/signed-in";
import { useGo } from "../navigation/go";
import {
  Button,
  clockOver,
  Heading,
  LoadFailed,
  Rows,
  Row,
  Screen,
  Sky,
  skyPartAt,
  type SkyPart,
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
  const insets = useSafeAreaInsets();
  const skyHeight = useRef(0);
  const [behindClock, setBehindClock] = useState<SkyPart>("picture");
  const { signs, ground } = clockOver(time, behindClock);
  return (
    <Screen
      is="tab"
      clockGround={ground}
      onScroll={(scrolled) => setBehindClock(skyPartAt(scrolled, skyHeight.current, insets.top))}
      top={
        <Sky time={time} onHeight={(height) => (skyHeight.current = height)}>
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
      {isHere ? <StatusBar style={signs} /> : null}
      {CARDS.map(({ key, HomeCard }) => (
        <HomeCard key={key} />
      ))}
      {entriesOf("home").map((entries) => (
        <EntryRows key={entries[0]?.key} entries={entries} />
      ))}

      <Heading>{t("en", "home.myHealth")}</Heading>
      <Text emphasis="secondary">
        {t(
          "en",
          `${isTeen(me) ? "teen.home.intro" : "home.intro"}${me.familyEnabled ? "" : ".noFamily"}`,
        )}
      </Text>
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
