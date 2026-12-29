import { t } from "@familia/copy";
import { byYearAndMonth, findWords, newestFirst, wordsOf } from "@familia/domain";
import { ink, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useDates } from "../../lib/me/dates";
import { TIMELINE, type TimelineItem, type TimelineKind } from "../../lib/me/timeline";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import {
  Button,
  Empty,
  Heading,
  KindIcon,
  LoadFailed,
  Loading,
  OneChoice,
  Screen,
  TextField,
  type Kind,
} from "../../ui";

import { styles } from "./parts";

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
  const { data, reload } = useLoad(() => {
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
  const says =
    words.length === 0 || ofKind.length === 0
      ? null
      : rows.length === 0
        ? t("en", "timeline.notFound")
        : rows.length === 1
          ? t("en", "timeline.found.one")
          : t("en", "timeline.found.many", { count: rows.length });

  return (
    <Screen intro={t("en", "timeline.intro")}>
      {all.length > 0 ? (
        <>
          <TextField
            label={t("en", "timeline.search")}
            hint={t("en", "timeline.search.hint")}
            value={search}
            onChange={setSearch}
            autoCorrect={false}
            autoCapitalize="none"
          />
          <OneChoice<Kind | "">
            label={t("en", "timeline.show")}
            needed
            choices={[
              { value: "", label: t("en", "timeline.everything") },
              ...TIMELINE.map((one) => ({ value: one.kind, label: t("en", one.title) })),
            ]}
            value={kind ?? ""}
            onChange={(next) => setKind(next || null)}
          />
        </>
      ) : null}
      {all.some((item) => item.isHidden) ? (
        <Text variant="bodySmall">{t("en", "timeline.sensitiveHint")}</Text>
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
      {says ? <Text accessibilityLiveRegion="polite">{says}</Text> : null}
      {rows.length > 0 ? (
        // Another filter or search starts again with the newest.
        <TimelineRows key={JSON.stringify([kind, words])} rows={rows} />
      ) : ofKind.length > 0 || loading || missing.length > 0 ? null : kind ? (
        <Text>{t("en", "timeline.noneOfKind")}</Text>
      ) : (
        <Empty text={t("en", "timeline.none")}>
          <Button label={t("en", "timeline.add")} onPress={() => go.to("Add")} />
        </Empty>
      )}
    </Screen>
  );
}

/** Below the year, and below the month in it. */
function TimelineRows({ rows }: { rows: Found[] }) {
  const { locale } = useDates();
  const [count, setCount] = useState(SOME);
  const month = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }),
    [locale],
  );
  return (
    <>
      {byYearAndMonth(rows.slice(0, count)).map(({ year, months }) => (
        <View key={year} style={styles.gap}>
          <Heading>{year || t("en", "timeline.noDate")}</Heading>
          {months.map(({ month: number, items }) => (
            <View key={number} style={styles.gap}>
              {year ? (
                <Heading level={3}>
                  {number
                    ? month.format(Date.UTC(2000, Number(number) - 1))
                    : t("en", "timeline.noMonth")}
                </Heading>
              ) : null}
              <Card style={{ gap: 0, paddingVertical: 0 }}>
                {items.map((item, at) => (
                  <Item key={item.key} item={item} isFirst={at === 0} />
                ))}
              </Card>
            </View>
          ))}
        </View>
      ))}
      {rows.length > count ? (
        <Button
          look="second"
          label={t("en", "timeline.more")}
          onPress={() => setCount(count + SOME)}
        />
      ) : null}
    </>
  );
}

/** Only a lab result can be opened here. The other kinds have their own lists under Records. */
function Item({ item, isFirst }: { item: Found; isFirst: boolean }) {
  const go = useGo();
  const { id, kind, name, one, when, more, marks, foundIn, isHidden } = item;
  // The name of a sensitive one says its kind already.
  const about = [...(isHidden ? [] : [one]), ...(when ? [when] : []), ...more].join(" · ");
  return (
    <View style={[own.item, !isFirst && own.apart]}>
      <View accessible style={own.words}>
        <KindIcon kind={kind} />
        <View style={own.text}>
          <Text style={styles.strong}>{name}</Text>
          <Text variant="bodySmall">{about}</Text>
          {marks.length > 0 ? (
            <Text variant="bodySmall" emphasis="secondary">
              {marks.join(" · ")}
            </Text>
          ) : null}
          {foundIn.length > 0 ? (
            <Text variant="bodySmall" emphasis="secondary">
              {t("en", "timeline.foundIn", { fields: foundIn.join(", ") })}
            </Text>
          ) : null}
        </View>
      </View>
      {kind === "results" ? (
        <Button
          look="quiet"
          label={t("en", "phone.open")}
          accessibilityLabel={`${t("en", "phone.open")}: ${name}`}
          onPress={() => go.to("LabResult", { id })}
        />
      ) : null}
    </View>
  );
}

const own = StyleSheet.create({
  item: { paddingVertical: space.s3 },
  apart: { borderTopWidth: 1, borderTopColor: ink[200] },
  words: { flexDirection: "row", gap: space.s3 },
  text: { flex: 1, gap: 2 },
});
