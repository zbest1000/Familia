import { BLOCK_LIMITS, t } from "@familia/copy";
import { mayHaveWorked, type FamilyAnswers, type FamilyPerson } from "@familia/sdk";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { whyOf } from "../../lib/family/family";
import { sayNext } from "../../lib/say-next";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { Fold, Loading, LoadFailed, Part, Problem, Row, Rows, Said, Switch, Text } from "../../ui";
import { AskFirst } from "../me/parts";

import { styles, WordHere, type Word } from "./parts";
import { Confirm, inWords, theySaid, whyNotOf } from "./related";

type Given = { familyId: string; person: FamilyPerson };

/**
 * What they are to this person, and the ways to what the two share and to an alert. Only for someone
 * with an age: without one there is a block between the two, and nothing to say about each other.
 */
export function AboutPerson({ familyId, person }: Given) {
  const go = useGo();
  const { userId, firstName: name } = person;
  const { data, failed, reload, refresh } = useLoad(
    () => api.familyAnswers(userId),
    t("en", "family.loadFailed"),
  );
  if (!data && !failed) return <Loading />;
  return (
    <>
      {data ? (
        <Related {...{ familyId, person, answers: data, refresh }} />
      ) : (
        <LoadFailed message={failed ?? ""} onRetry={() => void reload()} />
      )}
      <Rows>
        <Row
          kind="shared"
          title={t("en", "shared.from", { name })}
          onPress={() => go.to("SharedFrom", { userId })}
        />
        <Row
          kind="privacy"
          title={t("en", "phone.family.shareWith", { name })}
          onPress={() => go.to("ShareWithPerson", { userId })}
        />
        <Row
          kind="support"
          title={t("en", "family.alert.open")}
          onPress={() => go.to("AlertNew", { userId })}
        />
      </Rows>
      {data ? <Alerts {...{ userId, name, refresh }} isMuted={data.muted} /> : null}
    </>
  );
}

function Related({
  familyId,
  person: { userId, firstName: name },
  answers: { mine, theirs, suggested },
  refresh,
}: Given & { answers: FamilyAnswers; refresh: () => Promise<void> }) {
  const go = useGo();
  const [word, setWord] = useState<Word | null>(null);
  return (
    <Part title={t("en", "family.related", { name })}>
      <WordHere word={word} />
      <Rows>
        <Row
          kind="family"
          title={mine.type ? inWords(mine.type) : t("en", "family.related.none")}
          accessibilityLabel={`${t("en", "family.related", { name })}, ${
            mine.type ? inWords(mine.type) : t("en", "family.related.none")
          }`}
          onPress={() => go.to("FamilyRelated", { familyId, userId })}
        />
      </Rows>
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "family.related.whoSees", { name })}
      </Text>
      {theirs && suggested && mine.type === null ? (
        <View style={styles.part}>
          <Text>{theySaid(name, theirs)}</Text>
          <Confirm
            {...{ userId, name, suggested }}
            onDone={async (said) => {
              setWord((last) => ({ ...said, count: (last?.count ?? 0) + 1 }));
              await refresh();
            }}
          />
        </View>
      ) : null}
    </Part>
  );
}

/** Whether this person gets their alerts. They are never told. */
function Alerts({
  userId,
  name,
  isMuted,
  refresh,
}: {
  userId: string;
  name: string;
  isMuted: boolean;
  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean } | null>(null);
  async function onChange(isOn: boolean) {
    setBusy(true);
    setDone(null);
    setProblem(null);
    try {
      await api.setMuted(userId, !isOn);
      await refresh();
      setDone(t("en", isOn ? "family.mute.isOff" : "family.mute.isOn", { name }));
    } catch (err) {
      setProblem({ text: whyNotOf(err, name), isUnsure: mayHaveWorked(err) });
      await refresh();
    }
    setBusy(false);
  }
  return (
    <View style={styles.part}>
      <Switch
        label={t("en", "phone.family.alertsFrom", { name })}
        isOn={!isMuted}
        busy={busy}
        onChange={(isOn) => void onChange(isOn)}
      />
      <Said text={done} />
      <Problem text={problem?.text ?? null} isUnsure={problem?.isUnsure ?? false} />
    </View>
  );
}

/**
 * Whoever needs this may be in distress: it asks for no reason, says the three limits that matter
 * most, and keeps the others one press away. Nothing tells the other person.
 */
export function Block({
  person: { userId, firstName: name },
  label,
  onBlocked,
}: {
  person: Pick<FamilyPerson, "userId" | "firstName">;
  /** More than the button says, for a screen reader, where several are on one page. */
  label?: string;
  /** In place of going back, where the page is about more than this person. */
  onBlocked?: (said: string) => Promise<void>;
}) {
  const go = useGo();
  return (
    <AskFirst
      opener="quiet"
      open={t("en", "block.openFor", { name })}
      {...(label && { label })}
      title={t("en", "block.title", { name })}
      text={t("en", "block.does", { name })}
      yes={t("en", "block.yes")}
      no={t("en", "action.cancel")}
      why={whyOf(t("en", "block.failed"))}
      onYes={async () => {
        await api.blockPerson(userId);
        const said = t("en", "block.done", { name });
        if (onBlocked) return onBlocked(said);
        sayNext(said);
        return go.back();
      }}
    >
      <Text>{t("en", "block.limit.gone", { name })}</Text>
      <Text>{t("en", "block.limit.manager")}</Text>
      <Text>{t("en", "block.limit.others")}</Text>
      <Fold title={t("en", "block.limits")}>
        {BLOCK_LIMITS.map((limit) => (
          <Text key={limit}>{limit}</Text>
        ))}
      </Fold>
    </AskFirst>
  );
}

/**
 * Someone without an age: there is a block between the two. If it was this person who blocked them, it
 * says so. If not, they can block too, so that it also holds once the other one takes theirs back.
 * It never says that there is a block already, or whose. Also if nobody knows whose it is.
 */
export function BlockedByMe({ person }: { person: FamilyPerson }) {
  const go = useGo();
  const { data, failed } = useLoad(() => api.listBlocks(), t("en", "family.loadFailed"));
  if (!data && !failed) return <Loading />;
  if (!data?.some((one) => one.userId === person.userId)) return <Block person={person} />;
  return (
    <View style={styles.part}>
      <Text>{t("en", "family.person.blocked")}</Text>
      <Rows>
        <Row kind="security" title={t("en", "blocked.title")} onPress={() => go.to("Blocked")} />
      </Rows>
    </View>
  );
}
