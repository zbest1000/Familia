import { t } from "@familia/copy";
import { activityOf, oneForEach, type Activity } from "@familia/domain";
import { space } from "@familia/tokens";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { dayOf, wholeDayInWords } from "../../lib/dates";
import { keepTime } from "../../lib/one-line";
import { inOneLine } from "../../lib/one-line";
import { useLocale, useMe } from "../../lib/signed-in";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import {
  Button,
  Empty,
  Filters,
  Fold,
  LoadFailed,
  Part,
  Row,
  Rows,
  Screen,
  Text,
  WhenLoaded,
} from "../../ui";

type Scope = "mine" | "by_me";
type Page = Awaited<ReturnType<typeof api.listAudit>>;
type Entry = Page["items"][number];
const PAGE = 50;

/** What happened with their data, and what they did themselves. It can't be changed anywhere. */
export function ActivityScreen() {
  const { familyEnabled } = useMe();
  const [scope, setScope] = useState<Scope>("mine");
  return (
    <Screen intro={t("en", familyEnabled ? "audit.introFamily" : "audit.intro")}>
      <Filters<Scope>
        label={t("en", "audit.title")}
        value={scope}
        onChange={setScope}
        choices={[
          { value: "mine", label: t("en", "audit.aboutMe") },
          { value: "by_me", label: t("en", familyEnabled ? "audit.byMeFamily" : "audit.byMe") },
        ]}
      />
      {familyEnabled && scope === "by_me" ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "audit.byMeNoteFamily")}
        </Text>
      ) : null}
      {/* Its own list for each, so that a late answer never lands in the other one. */}
      <Entries key={scope} scope={scope} />
    </Screen>
  );
}

function Entries({ scope }: { scope: Scope }) {
  const loaded = useLoad(() => api.listAudit({ scope, limit: PAGE }), t("en", "audit.loadFailed"));
  return <WhenLoaded of={loaded}>{(first) => <List scope={scope} first={first} />}</WhenLoaded>;
}

/**
 * The newest page in front of what is there. If something is missing in between, because more than
 * a page has happened since, it begins anew.
 */
export function withNewest(newest: Page, before: Page): Page {
  const isNew = new Set(newest.items.map(({ eventId }) => eventId));
  const older = before.items.filter(({ eventId }) => !isNew.has(eventId));
  if (older.length === before.items.length) return newest;
  return { items: [...newest.items, ...older], nextCursor: before.nextCursor };
}

function List({ scope, first }: { scope: Scope; first: Page }) {
  const { familyEnabled } = useMe();
  const locale = useLocale();
  const [all, setAll] = useState(first);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // It is asked for again when they come back to the app.
  useEffect(() => setAll((before) => withNewest(first, before)), [first]);

  async function onMore() {
    if (!all.nextCursor) return;
    setBusy(true);
    setProblem(null);
    try {
      const next = await api.listAudit({ scope, cursor: all.nextCursor, limit: PAGE });
      setAll(({ items }) => ({ ...next, items: [...items, ...next.items] }));
    } catch (err) {
      setProblem(whyFailed(err, t("en", "audit.loadFailed")));
    }
    setBusy(false);
  }

  if (all.items.length === 0) return <Empty kind="activity" text={t("en", "audit.empty")} />;
  const days = inDays(oneForEach(all.items), (one) => activityOf(one, { familyEnabled }));
  return (
    <View style={styles.days}>
      {days.map(({ day, groups }) => (
        <Part key={day} title={wholeDayInWords(locale, day)}>
          <Rows>
            {groups.map(({ key, ...group }) => (
              <Group key={key} {...group} />
            ))}
          </Rows>
        </Part>
      ))}
      {problem ? (
        <LoadFailed message={problem} onRetry={() => void onMore()} />
      ) : all.nextCursor ? (
        <Button
          look="second"
          label={t("en", "audit.loadMore")}
          busy={busy}
          onPress={() => void onMore()}
        />
      ) : null}
    </View>
  );
}

type SameKind<E> = { key: string; activity: Activity; entries: [E, ...E[]] };

/**
 * By the day, where the phone is. What happened again within the same hour is together, at the
 * place of the newest one, with all of them in it.
 */
export function inDays<E extends { createdAt: string }>(
  entries: E[],
  activityOfOne: (entry: E) => Activity,
): { day: string; groups: SameKind<E>[] }[] {
  const days = new Map<string, Map<string, SameKind<E>>>();
  for (const entry of entries) {
    const time = new Date(entry.createdAt);
    const activity = activityOfOne(entry);
    const day = dayOf(time);
    const key = `${activity} ${time.getHours()}`;
    const groups = days.get(day) ?? new Map<string, SameKind<E>>();
    days.set(day, groups);
    const group = groups.get(key);
    if (group) group.entries.push(entry);
    else groups.set(key, { key, activity, entries: [entry] });
  }
  return [...days].map(([day, groups]) => ({ day, groups: [...groups.values()] }));
}

/**
 * With the seconds: several can be within a minute. Those within the same second are one line that
 * says how many, so that nothing is left out.
 */
export function bySecond(times: string[]): { time: string; count: number }[] {
  const lines: { time: string; count: number }[] = [];
  for (const time of times) {
    const last = lines.at(-1);
    if (last?.time === time) last.count += 1;
    else lines.push({ time, count: 1 });
  }
  return lines;
}

function Group({ activity, entries }: Omit<SameKind<Entry>, "key">) {
  const locale = useLocale();
  const timeOf = ({ createdAt }: Entry, timeStyle: "short" | "medium") =>
    keepTime(new Intl.DateTimeFormat(locale, { timeStyle }).format(new Date(createdAt)));
  const title = t("en", `activity.${activity}`);
  const newest = timeOf(entries[0], "short");
  if (entries.length === 1) return <Row title={title} note={newest} />;
  const again = t("en", "phone.acct.again", { count: entries.length });
  return (
    <Fold title={title} summary={inOneLine([newest, again])}>
      <View style={styles.times}>
        {bySecond(entries.map((one) => timeOf(one, "medium"))).map(({ time, count }, at) => (
          <Text key={at} variant="bodySmall" emphasis="secondary">
            {inOneLine([time, count > 1 && t("en", "phone.acct.times", { count })])}
          </Text>
        ))}
      </View>
    </Fold>
  );
}

const styles = StyleSheet.create({
  days: { gap: space.s7, paddingTop: space.s2 },
  times: { gap: space.s1 },
});
