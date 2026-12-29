import { t } from "@familia/copy";
import { activityOf, oneForEach } from "@familia/domain";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { useMe } from "../../lib/signed-in";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { Button, Empty, OneChoice, Problem, Screen, WhenLoaded } from "../../ui";

import { styles } from "./parts";

type Scope = "mine" | "by_me";
type Page = Awaited<ReturnType<typeof api.listAudit>>;
const PAGE = 50;

/** What happened with their data, and what they did themselves. It can't be changed anywhere. */
export function ActivityScreen() {
  const { familyEnabled } = useMe();
  const [scope, setScope] = useState<Scope>("mine");
  return (
    <Screen intro={t("en", familyEnabled ? "audit.introFamily" : "audit.intro")}>
      <OneChoice<Scope>
        label={t("en", "audit.title")}
        needed
        value={scope}
        onChange={(next) => setScope(next ?? "mine")}
        choices={[
          { value: "mine", label: t("en", "audit.aboutMe") },
          { value: "by_me", label: t("en", familyEnabled ? "audit.byMeFamily" : "audit.byMe") },
        ]}
      />
      {familyEnabled && scope === "by_me" ? <Text>{t("en", "audit.byMeNoteFamily")}</Text> : null}
      {/* Its own list for each, so that a late answer never lands in the other one. */}
      <Entries key={scope} scope={scope} />
    </Screen>
  );
}

function Entries({ scope }: { scope: Scope }) {
  const loaded = useLoad(() => api.listAudit({ scope, limit: PAGE }), t("en", "audit.loadFailed"));
  return <WhenLoaded of={loaded}>{(first) => <List scope={scope} first={first} />}</WhenLoaded>;
}

function List({ scope, first }: { scope: Scope; first: Page }) {
  const { familyEnabled } = useMe();
  const { moment } = useDates();
  /** Those after the first page. */
  const [more, setMore] = useState<Page[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const cursor = (more.at(-1) ?? first).nextCursor;
  const items = [first, ...more].flatMap((page) => page.items);

  async function onMore() {
    if (!cursor) return;
    setBusy(true);
    setProblem(null);
    try {
      const next = await api.listAudit({ scope, cursor, limit: PAGE });
      setMore((before) => [...before, next]);
    } catch (err) {
      setProblem(whyFailed(err, t("en", "audit.loadFailed")));
    }
    setBusy(false);
  }

  if (items.length === 0) return <Empty text={t("en", "audit.empty")} />;
  return (
    <>
      <Card style={styles.gap}>
        {oneForEach(items).map((one) => (
          <View key={one.eventId} accessible style={styles.line}>
            <Text>{t("en", `activity.${activityOf(one, { familyEnabled })}`)}</Text>
            <Text variant="bodySmall" emphasis="secondary">
              {moment(one.createdAt)}
            </Text>
          </View>
        ))}
      </Card>
      <Problem text={problem} />
      {cursor ? (
        <Button
          look="second"
          label={t("en", "audit.loadMore")}
          busy={busy}
          onPress={() => void onMore()}
        />
      ) : null}
    </>
  );
}
