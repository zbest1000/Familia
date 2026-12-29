import { t } from "@familia/copy";
import { byYearAndMonth, findWords, newestFirst, wordsOf } from "@familia/domain";
import { space } from "@familia/tokens";
import { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useDates } from "../../lib/me/dates";
import { screenOf, TIMELINE, type TimelineItem, type TimelineKind } from "../../lib/me/timeline";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import {
  Button,
  Empty,
  Filters,
  LoadFailed,
  Loading,
  Part,
  Row,
  Rows,
  Screen,
  Text,
  TextField,
  type Kind,
} from "../../ui";

/** The rows of each kind, or null if they couldn't be loaded. */
type Loaded = ReadonlyMap<Kind, TimelineItem[] | null>;
const NOTHING: Loaded = new Map();
type Found = TimelineItem & { foundIn: string[] };

/** How many rows are there at first, and how many more each time. */
const SOME = 100;

/**
 * Everything the person has, in one list. It loads the lists of all kinds, and the filter and
 * the search work on them here: what someone looks for never leaves the phone.
 */
export function TimelineScreen() {
  const dates = useDates();
  const go = useGo();
  const [kind, setKind] = useState<Kind | null>(null);
  const [search, setSearch] = useState("");
  const [isRetrying, setIsRetrying] = useState(false);
  /** The last good answer for each kind. */
  const known = useRef<Loaded>(new Map());

  async function load(kinds: TimelineKind[]): Promise<Loaded> {
    const answers = await Promise.all(
      kinds.map(async (one) => {
        // If it can't be asked again now, what was there stays.
        const items = await one.load(dates).catch(() => known.current.get(one.kind) ?? null);
        return [one.kind, items] as const;
      }),
    );
    known.current = new Map([...known.current, ...answers]);
    return known.current;
  }
  /** What "Try again" asks for. All of them when the person comes back to the screen. */
  const wanted = useRef(TIMELINE);
  const { data, reload, refresh } = useLoad(() => {
    const kinds = wanted.current;
    wanted.current = TIMELINE;
    return load(kinds);
  });
  async function onRetry(kinds: TimelineKind[]) {
    wanted.current = kinds;
    setIsRetrying(true);
    await reload();
    setIsRetrying(false);
  }
  const loading = data === null || isRetrying;
  const loaded: Loaded = data ?? NOTHING;

  const missing = TIMELINE.filter((one) => loaded.get(one.kind) === null);
  const all = useMemo(() => [...loaded.values()].flatMap((items) => items ?? []), [loaded]);
  const ofKind = useMemo(() => all.filter((item) => !kind || item.kind === kind), [all, kind]);
  const words = useMemo(() => wordsOf(search), [search]);
  const rows = useMemo(
    () =>
      newestFirst(
        ofKind.flatMap((item): Found[] => {
          const { name, one, when, more, marks, details } = item;
          const foundIn = findWords(words, [name, one, when ?? "", ...more, ...marks], details);
          return foundIn ? [{ ...item, foundIn }] : [];
        }),
      ),
    [ofKind, words],
  );
  const isSearching = words.length > 0 && ofKind.length > 0;
  const clear = (
    <Button look="quiet" label={t("en", "phone.num.clear")} onPress={() => setSearch("")} />
  );

  return (
    <Screen parts intro={t("en", "timeline.intro")} refresh={refresh}>
      {all.length > 0 ? (
        <View style={styles.find}>
          <TextField
            label={t("en", "timeline.search")}
            hint={t("en", "timeline.search.hint")}
            value={search}
            onChange={setSearch}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
          />
          {all.some((item) => item.isHidden) ? (
            <Text variant="bodySmall" emphasis="secondary">
              {t("en", "timeline.sensitiveHint")}
            </Text>
          ) : null}
          <Filters<Kind | "">
            label={t("en", "timeline.show")}
            choices={[
              { value: "", label: t("en", "timeline.everything") },
              ...TIMELINE.map((one) => ({ value: one.kind, label: t("en", one.title) })),
            ]}
            value={kind ?? ""}
            onChange={(next) => setKind(next || null)}
          />
          {isSearching && rows.length > 0 ? (
            <View style={styles.found}>
              <Text accessibilityLiveRegion="polite" style={styles.count}>
                {rows.length === 1
                  ? t("en", "timeline.found.one")
                  : t("en", "timeline.found.many", { count: rows.length })}
              </Text>
              {clear}
            </View>
          ) : null}
        </View>
      ) : null}
      {loading ? (
        <Loading />
      ) : missing.length > 0 ? (
        <LoadFailed
          message={t("en", "timeline.loadFailed", {
            kinds: missing.map((one) => t("en", one.title)).join(", "),
          })}
          onRetry={() => void onRetry(missing)}
        />
      ) : null}
      {rows.length > 0 ? (
        // Another filter or search starts again with the newest.
        <TimelineRows key={JSON.stringify([kind, words])} rows={rows} />
      ) : isSearching ? (
        <View style={styles.nothing}>
          <Text accessibilityLiveRegion="polite">{notFound(search.trim(), kind)}</Text>
          {clear}
          {kind ? (
            <Button
              look="quiet"
              label={t("en", "phone.num.everywhere")}
              onPress={() => setKind(null)}
            />
          ) : null}
        </View>
      ) : loading || missing.length > 0 ? null : kind ? (
        <Empty text={t("en", "timeline.noneOfKind")} />
      ) : (
        <Empty kind="timeline" text={t("en", "timeline.none")}>
          <Button label={t("en", "timeline.add")} onPress={() => go.to("Add")} />
        </Empty>
      )}
    </Screen>
  );
}

/** What was looked for, and where. */
function notFound(words: string, kind: Kind | null): string {
  const title = TIMELINE.find((one) => one.kind === kind)?.title;
  return title
    ? t("en", "phone.num.notFoundIn", { words, kind: t("en", title) })
    : t("en", "phone.num.notFound", { words });
}

/** Below the month and its year. What has no month is at the end of its year. */
function TimelineRows({ rows }: { rows: Found[] }) {
  const { locale } = useDates();
  const [count, setCount] = useState(SOME);
  const format = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }),
    [locale],
  );
  const titleOf = (year: string, month: string) => {
    if (!year) return t("en", "timeline.noDate");
    if (!month) return t("en", "phone.num.noMonth", { year });
    return format.format(new Date(`${year}-${month}-01T00:00:00.000Z`));
  };
  return (
    <>
      {byYearAndMonth(rows.slice(0, count)).flatMap(({ year, months }) =>
        months.map(({ month, items }) => (
          <Part key={`${year}-${month}`} title={titleOf(year, month)}>
            <Rows>
              {items.map((item) => (
                <Item key={item.key} item={item} />
              ))}
            </Rows>
          </Part>
        )),
      )}
      {rows.length > count ? (
        <Button
          look="quiet"
          label={t("en", "timeline.more")}
          onPress={() => setCount(count + SOME)}
        />
      ) : null}
    </>
  );
}

/** A sensitive one says nothing here, and also not on its own screen until they press Show. */
function Item({ item }: { item: Found }) {
  const go = useGo();
  const { id, kind, name, one, when, more, marks, foundIn, isHidden } = item;
  const found = t("en", "timeline.foundIn", { fields: foundIn.join(", ") });
  // The name of a sensitive one says its kind already.
  const about = [isHidden ? null : one, when].filter(Boolean).join(" · ");
  return (
    <Row
      kind={isHidden ? "covered" : kind}
      title={name}
      note={[about, more.join(" · "), marks.join(" · "), foundIn.length > 0 ? found : ""].filter(
        Boolean,
      )}
      onPress={() => go.to(...screenOf(kind, id))}
    />
  );
}

const styles = StyleSheet.create({
  find: { gap: space.s4 },
  found: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.s4 },
  count: { flexGrow: 1 },
  nothing: { gap: space.s2 },
});
