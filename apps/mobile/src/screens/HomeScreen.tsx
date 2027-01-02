import { t } from "@familia/copy";
import {
  isDenied,
  isSensitive,
  knownInWords,
  knownOf,
  RECORD_KINDS,
  shownName,
  type VisitTime,
  type HealthProfile,
} from "@familia/domain";
import { visitInWords } from "@familia/records";
import { isTeen } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useIsFocused } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { entriesOf, entryAt, features } from "../features";
import { EntryRows } from "../features/EntryRows";
import { askAgain } from "../lib/account";
import { api } from "../lib/api";
import { dayInWords, todayInWords, useNow, dayOf } from "../lib/dates";
import { visitAfterToday } from "../lib/home-day";
import {
  countAnswered,
  countInWords,
  isNew,
  KnowsMyHealth,
  useFreshHealth,
  useMyHealth,
  type Lists,
} from "../lib/my-health";
import { notice } from "../lib/notice";
import { useLocale, useMe } from "../lib/signed-in";
import { useGo } from "../navigation/go";
import { recordRoutes } from "../records/routes";
import {
  Button,
  Buttons,
  Card,
  Cell,
  Cells,
  Heading,
  ICONS,
  Loading,
  LoadFailed,
  MaybeOld,
  Note,
  Part,
  Problem,
  RoundButton,
  Rows,
  Row,
  Screen,
  Sky,
  Text,
  timeAt,
  useClockOverSky,
  useSkyHeight,
} from "../ui";
import { looks } from "../ui/looks";

import { FamilyNewsOnHome } from "./family/FamilyNews";
import { GuardianNewsOnHome } from "./teen/GuardianNotices";

/** What each kind of record is. Only how many: others can see it. */
const KINDS = RECORD_KINDS.map((kind) => ({ kind, entry: entryAt("records", kind) }));

/** What features show on Home. The day of today comes first, and the next visit after it. */
const CARDS = features.flatMap(({ key, HomeCard }) => (HomeCard ? [{ key, HomeCard }] : []));
const TODAY = CARDS.filter(({ key }) => key === "doses");
const OTHERS = CARDS.filter(({ key }) => key !== "doses");

const VISITS = recordRoutes("visits");
/** The short screens with questions about their health, as on the website. */
const QUESTIONS = 7;

/**
 * The day of today, and the ways to everything else. Others can see this screen, so it names no
 * medicine, no condition and no doctor.
 */
export const HomeScreen = () => (
  <KnowsMyHealth>
    <Home />
  </KnowsMyHealth>
);

function Home() {
  const me = useMe();
  const { lists, profile, reloadFailed } = useMyHealth();
  useFreshHealth();
  const isEmpty = lists.data !== null && isNew(lists.data, profile);
  const failed = lists.data ? null : lists.failed;
  const isLoading = !lists.data && !failed;
  return (
    <Page>
      {TODAY.map(({ key, HomeCard }) => (
        <HomeCard key={key} />
      ))}
      {lists.data ? <NextVisit lists={lists.data} isOld={lists.isOld} /> : null}
      {me.familyEnabled ? <FamilyNewsOnHome /> : null}
      <GuardianNewsOnHome />
      {/* Also one that shows nothing and brings in numbers from the health app of the phone. */}
      {OTHERS.map(({ key, HomeCard }) => (
        <HomeCard key={key} />
      ))}
      {entriesOf("home").map((entries) => (
        <EntryRows key={entries[0]?.key} entries={entries} />
      ))}
      <MarkedSensitive />
      {profile?.endedAnswers?.length ? <AnswerEnded /> : null}

      {isEmpty ? <GoodStart /> : null}
      {/* Its name comes with it, and with the next visit above it. Else both would jump down just when
        they reach for them. */}
      {isLoading ? <Loading as="cells" /> : null}
      {isEmpty || isLoading ? null : (
        <Part title={t("en", "home.myHealth")}>
          {failed ? (
            <LoadFailed message={failed} onRetry={() => reloadFailed()} />
          ) : lists.data ? (
            <>
              {lists.isOld ? <MaybeOld onRetry={() => reloadFailed()} /> : null}
              <Counts lists={lists.data} profile={profile} />
            </>
          ) : null}
        </Part>
      )}

      <Ways />
      <Text variant="bodySmall" emphasis="secondary">
        {t(
          "en",
          `${isTeen(me) ? "teen.home.intro" : "home.intro"}${me.familyEnabled ? "" : ".noFamily"}`,
        )}
      </Text>
    </Page>
  );
}

/** The sky of this hour with the greeting, and the page below it. */
function Page({ children }: { children: ReactNode }) {
  const me = useMe();
  const go = useGo();
  const locale = useLocale();
  const isHere = useIsFocused();
  const now = useNow();
  const time = timeAt(now.getHours());
  const picture = useSkyHeight();
  const skyHeight = useRef(0);
  const [isAtTop, setAtTop] = useState(true);
  const { signs, ground, moved } = useClockOverSky(time, picture);
  return (
    <Screen
      is="tab"
      head="none"
      parts
      clockGround={ground}
      onScroll={(scrolled) => {
        moved(scrolled, skyHeight.current);
        setAtTop(scrolled <= space.s2);
      }}
      // Help is always in reach, wherever the page is.
      pinned={
        <RoundButton
          onPicture
          isOver={!isAtTop}
          icon={ICONS.emergency}
          label={t("en", "phone.home.emergency")}
          onPress={() => go.open(entryAt("me", "emergency"))}
        />
      }
      top={
        <Sky time={time} height={picture} onHeight={(height) => (skyHeight.current = height)}>
          <View>
            <Text variant="bodySmall" style={looks.light}>
              {todayInWords(locale, now)}
            </Text>
            <Heading level={1} isGreeting style={looks.light}>
              {t("en", "home.hello", { name: shownName(me.firstName) })}
            </Heading>
          </View>
          <Text style={looks.light}>{t("en", "home.checkIn")}</Text>
          <Button
            look="light"
            label={t("en", "home.startCheckIn")}
            onPress={() => go.open(entryAt("add", "checkIns"))}
            style={styles.button}
          />
        </Sky>
      }
    >
      {isHere ? <StatusBar style={signs} /> : null}
      {children}
    </Screen>
  );
}

/** When it is, and never with whom. Of a sensitive one only that there is one. */
function NextVisit({ lists, isOld }: { lists: Lists; isOld: boolean }) {
  const go = useGo();
  const locale = useLocale();
  const now = useNow();
  const next = visitAfterToday(lists.visits, now);
  if (!next) return null;
  const { record, start } = next;
  const open = t("en", "home.nextVisit.open");
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "home.nextVisit")}</Heading>
      <Text>
        {isSensitive(record)
          ? t("en", "home.nextVisit.sensitive")
          : nearInWords(locale, start, dayOf(now))}
      </Text>
      {isOld ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "phone.ui.maybeOld")}
        </Text>
      ) : null}
      <Button
        look="second"
        compact
        label={open}
        style={styles.button}
        onPress={() => go.to(VISITS.one, { kind: "visits", id: record.id })}
      />
      <Button
        look="quiet"
        label={t("en", "home.nextVisit.packet")}
        onPress={() => go.open(entryAt("records", "packet"))}
      />
    </Card>
  );
}

/** "Tomorrow at 9:30 AM", or as the record says it if only a month or a year is known. */
function nearInWords(locale: string, start: VisitTime, today: string): string {
  const whole = visitInWords(locale, start);
  const known = knownOf(start);
  if (start.precision !== "time" && start.precision !== "day") return whole;
  // All else that it says stays, such as that the time is the one there.
  return whole.replace(knownInWords(locale, known), dayInWords(locale, known, today));
}

function Counts({ lists, profile }: { lists: Lists; profile: HealthProfile | null }) {
  const go = useGo();
  return (
    <Cells>
      {KINDS.map(({ kind, entry }) => (
        <Cell
          key={kind}
          kind={kind}
          title={t("en", entry.title)}
          // eslint-disable-next-line security/detect-object-injection -- one of six names
          note={countInWords(kind, lists[kind], profile)}
          onPress={() => go.open(entry)}
        />
      ))}
    </Cells>
  );
}

/** For someone who has written nothing down yet. It goes away with the first record. */
function GoodStart() {
  const go = useGo();
  const row = (kind: "medications" | "allergies" | "emergency", title: string) => (
    <Row
      kind={kind}
      title={title}
      onPress={() => go.open(entryAt(kind === "emergency" ? "me" : "add", kind))}
    />
  );
  return (
    <Part title={t("en", "phone.home.start")}>
      <Text emphasis="secondary">{t("en", "phone.home.start.about")}</Text>
      <Rows>
        {row("medications", t("en", "phone.home.start.medication"))}
        {row("allergies", t("en", "phone.home.start.allergy"))}
        {row("emergency", t("en", "phone.home.start.card"))}
      </Rows>
    </Part>
  );
}

/** A record says something else now than they did. Not which one: others can see this screen. */
function AnswerEnded() {
  const go = useGo();
  return (
    <Note>
      <Text>{t("en", "home.ended")}</Text>
      <Button
        look="second"
        compact
        label={t("en", "home.endedLink")}
        onPress={() => go.open(entryAt("me", "health"))}
      />
    </Note>
  );
}

/**
 * Some records were marked as sensitive for them. Their account keeps that, so it is closed on all
 * their devices. If nobody hears that they closed it, it comes back the next time.
 */
function MarkedSensitive() {
  const me = useMe();
  const go = useGo();
  const [isClosed, setClosed] = useState(false);
  if (!me.sensitiveNoticeAt || isClosed) return null;
  const close = () => {
    setClosed(true);
    void api
      .endSensitiveNotice()
      .then(askAgain)
      .catch(() => undefined);
  };
  return (
    <Note>
      <Text>{t("en", "sensitive.notice")}</Text>
      <Buttons>
        <Button
          look="second"
          label={t("en", "sensitive.noticeLink")}
          onPress={() => {
            close();
            go.to("Records");
          }}
        />
        <Button look="quiet" label={t("en", "phone.ui.close")} onPress={close} />
      </Buttons>
    </Note>
  );
}

/** To the family, and to the questions about their health until all are answered. */
function Ways() {
  const me = useMe();
  const go = useGo();
  const answered = useAnswered();
  const { refreshProfile } = useMyHealth();
  const [dismissing, setDismissing] = useState<"busy" | "failed" | "done" | null>(null);
  const showsSetUp = answered !== null && answered < QUESTIONS && dismissing !== "done";

  async function dismiss() {
    setDismissing("busy");
    try {
      await api.changeHealthProfile({ dismissPrompt: true });
    } catch {
      setDismissing("failed");
      return;
    }
    setDismissing("done");
    notice.show(t("en", "home.setUp.dismissed"));
    refreshProfile();
  }

  if (!me.familyEnabled && !showsSetUp) return null;
  return (
    <View style={styles.ways}>
      <Rows>
        {me.familyEnabled ? (
          <Row
            kind="family"
            title={t("en", "nav.family")}
            note={t("en", "home.family")}
            onPress={() => go.to("Family")}
          />
        ) : null}
        {showsSetUp ? (
          <Row
            kind="questions"
            title={t("en", "home.setUp")}
            note={t("en", "phone.home.setUp", { count: answered })}
            onPress={() => go.open(entryAt("me", "health"))}
          />
        ) : null}
      </Rows>
      {showsSetUp ? (
        <>
          <Problem
            text={dismissing === "failed" ? t("en", "home.setUp.dismissFailed") : null}
            isUnsure
          />
          <Button
            look="quiet"
            busy={dismissing === "busy"}
            label={t("en", "home.setUp.dismiss")}
            onPress={() => void dismiss()}
          />
        </>
      ) : null}
    </View>
  );
}

/** How many of the questions have an answer. Null if nobody knows, or if they closed this. */
function useAnswered(): number | null {
  const { lists, profile } = useMyHealth();
  if (!lists.data || !profile || profile.promptDismissedAt) return null;
  const { allergies, medications, conditions } = lists.data;
  const has = (records: object[]) =>
    records.some((record) => !isDenied({ verificationStatus: "", ...record }));
  return countAnswered({
    profile,
    hasAny: {
      allergies: has(allergies),
      medications: has(medications),
      conditions: has(conditions),
    },
  });
}

const styles = StyleSheet.create({
  // Further from what is above it than that is from its title.
  button: { marginTop: space.s2 },
  card: { gap: space.s2 },
  ways: { gap: space.s2 },
});
