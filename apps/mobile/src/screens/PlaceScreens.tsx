// Records, Add and Me: every area that the website has there. See features/.

import { t } from "@familia/copy";
import { RECORD_KINDS } from "@familia/domain";
import { space } from "@familia/tokens";
import { Pressable, StyleSheet, View } from "react-native";

import { entryAt, groupsOf, type EntryGroup, type Entry } from "../features";
import { EntryRows } from "../features/EntryRows";
import { emailToRead } from "../lib/email";
import { countInWords, KnowsMyHealth, useFreshHealth, useMyHealth } from "../lib/my-health";
import { useMe } from "../lib/signed-in";
import { SUPPORT_EMAIL, writeToSupport } from "../lib/website";
import { useGo } from "../navigation/go";
import {
  Button,
  Card,
  Cell,
  Cells,
  colors,
  corners,
  Heading,
  Icon,
  ICONS,
  KindIcon,
  looks,
  MaybeOld,
  Part,
  Row,
  Rows,
  Screen,
  Text,
  useLargeText,
} from "../ui";
import { MIN_TARGET } from "../ui/looks";
import { VERY_LARGE } from "../ui/Row";

import { SignOutButton } from "./SignOutButton";

const opensWebsite = ({ opens }: Entry) => "page" in opens;

/** Once for a list, however many of its rows leave the app. */
function AboutWebsite({ groups }: { groups: EntryGroup[] }) {
  if (!groups.some(({ entries }) => entries.some(opensWebsite))) return null;
  return (
    <Text variant="bodySmall" emphasis="secondary">
      {t("en", "phone.onWebsite.about")}
    </Text>
  );
}

/** A list with a title, if it has one. */
function Group({
  group: { title, entries },
  countOf,
}: {
  group: EntryGroup;
  countOf?: (entry: Entry) => string | undefined;
}) {
  const rows = <EntryRows entries={entries} {...(countOf && { countOf })} />;
  return title ? <Part title={t("en", title)}>{rows}</Part> : rows;
}

const RECORDS = groupsOf("records");

export const RecordsScreen = () => (
  <KnowsMyHealth>
    <Records />
  </KnowsMyHealth>
);

function Records() {
  const { lists, profile, reloadFailed } = useMyHealth();
  useFreshHealth();
  /** What Home says too. Until it has loaded, and if it can't be, there is only the name. */
  function countOf({ key }: Entry) {
    const kind = RECORD_KINDS.find((one) => one === key);
    // eslint-disable-next-line security/detect-object-injection -- one of six names
    return lists.data && kind ? countInWords(kind, lists.data[kind], profile) : undefined;
  }
  return (
    <Screen is="tab" title={t("en", "nav.records")} intro={t("en", "records.intro")} parts>
      {lists.data && lists.isOld ? <MaybeOld onRetry={() => reloadFailed()} /> : null}
      {/* Without a number, a list would seem to be empty, or the page not to be done. */}
      {!lists.data && lists.failed ? (
        <MaybeOld says={t("en", "phone.home.countsFailed")} onRetry={() => reloadFailed()} />
      ) : null}
      {RECORDS.map((group) => (
        <Group key={group.entries[0]?.key} group={group} countOf={countOf} />
      ))}
      <AboutWebsite groups={RECORDS} />
    </Screen>
  );
}

/** The check-in, what can be written down, and what is measured or kept each day. */
const [CHECK_IN, KINDS, ...MORE] = groupsOf("add");

export function AddScreen() {
  const go = useGo();
  return (
    <Screen is="tab" title={t("en", "nav.add")} intro={t("en", "add.intro")}>
      {CHECK_IN?.entries.map((entry) => (
        <CheckIn key={entry.key} entry={entry} />
      ))}
      <Cells>
        {KINDS?.entries.map((entry) => (
          <Cell
            key={entry.key}
            kind={entry.kind ?? "documents"}
            title={t("en", entry.title)}
            note={
              opensWebsite(entry)
                ? t("en", "phone.onWebsite")
                : entry.explains && entry.about
                  ? t("en", entry.about)
                  : undefined
            }
            onPress={() => go.open(entry)}
          />
        ))}
      </Cells>
      {MORE.map((group) => (
        <Group key={group.entries[0]?.key} group={group} />
      ))}
    </Screen>
  );
}

/** What most people come for, so it is the only dark thing on the page. */
function CheckIn({ entry }: { entry: Entry }) {
  const go = useGo();
  const about = entry.about && t("en", entry.about);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[t("en", entry.title), about].filter(Boolean).join(", ")}
      onPress={() => go.open(entry)}
      android_ripple={{ color: colors.actPressed }}
      style={({ pressed }) => [styles.checkIn, pressed && styles.pressed]}
    >
      {entry.kind ? <KindIcon kind={entry.kind} /> : null}
      <View style={styles.words}>
        <Text strong style={looks.light}>
          {t("en", entry.title)}
        </Text>
        {about ? (
          <Text variant="bodySmall" style={looks.light}>
            {about}
          </Text>
        ) : null}
      </View>
      <Icon lines={ICONS.goOn} color={colors.onAct} size={20} />
    </Pressable>
  );
}

const ME = groupsOf("me").filter(({ title, entries }) => title ?? entries[0]?.key !== "emergency");

export function MeScreen() {
  const me = useMe();
  return (
    <Screen is="tab" head="own" parts>
      <View style={styles.name}>
        <Heading level={1}>{[me.firstName, me.lastName].filter(Boolean).join(" ")}</Heading>
        {me.email ? (
          <Text variant="bodySmall" emphasis="secondary" accessibilityLabel={me.email}>
            {emailToRead(me.email)}
          </Text>
        ) : null}
      </View>
      <EmergencyCard />
      {ME.map((group) => (
        <Group key={group.entries[0]?.key} group={group} />
      ))}
      <AboutWebsite groups={ME} />
      {SUPPORT_EMAIL ? (
        <Part title={t("en", "support.title")}>
          <Rows>
            <Row
              kind="support"
              role="link"
              title={t("en", "phone.home.support")}
              note={emailToRead(SUPPORT_EMAIL)}
              accessibilityLabel={`${t("en", "phone.home.support")}, ${SUPPORT_EMAIL}`}
              onPress={() => void writeToSupport()}
            />
          </Rows>
        </Part>
      ) : null}
      <SignOutButton />
    </Screen>
  );
}

/** First and larger than the others: it is looked for when there is no time to look. */
function EmergencyCard() {
  const go = useGo();
  const entry = entryAt("me", "emergency");
  // As a `Row`: beside many lines, the icon stands at the first one.
  const isVeryLarge = useLargeText(VERY_LARGE);
  const title = t("en", entry.title);
  return (
    <Card style={styles.card}>
      <View style={[styles.line, isVeryLarge && styles.fromTop]}>
        <KindIcon kind="emergency" size={isVeryLarge ? 36 : 44} />
        <View style={styles.words}>
          <Heading>{title}</Heading>
          {entry.about ? <Text emphasis="secondary">{t("en", entry.about)}</Text> : null}
        </View>
      </View>
      <Button
        look="second"
        label={t("en", "phone.open")}
        accessibilityLabel={`${t("en", "phone.open")}: ${title}`}
        onPress={() => go.open(entry)}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  checkIn: {
    minHeight: MIN_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    padding: space.s4,
    borderRadius: corners.card,
    backgroundColor: colors.act,
    overflow: "hidden",
  },
  pressed: { backgroundColor: colors.actPressed },
  words: { flex: 1 },
  name: { gap: space.s1 },
  card: { gap: space.s4 },
  line: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  fromTop: { alignItems: "flex-start" },
});
