import { t } from "@familia/copy";
import { addedSince, onlyWithCandidates } from "@familia/domain";
import { Card, Text } from "@familia/ui-mobile";
import { useEffect, useState } from "react";

import { api, getUserId } from "../../lib/api";
import { readCardCopy, removeCardCopy, writeCardCopy, type CardCopy } from "../../lib/me/card-copy";
import { useFreshAuth } from "../../lib/me/fresh-auth";
import { useMe } from "../../lib/signed-in";
import { useLoad } from "../../lib/use-load";
import { openWebsite } from "../../lib/website";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Empty, Loading, LoadFailed, Problem, Row, Rows, Screen } from "../../ui";

import { CallNumber } from "./CallNumber";
import { CardView } from "./CardView";
import { Copy } from "./KeptCard";
import { Part, Said, styles } from "./parts";

import type { EmergencyCard } from "@familia/sdk";

/** The copy on this phone. Undefined until it was looked for. */
function useCopy() {
  const { id } = useMe();
  const [copy, setCopy] = useState<CardCopy | null | undefined>(undefined);
  useEffect(() => {
    void readCardCopy().then((found) => setCopy(found?.owner === id ? found : null));
  }, [id]);
  return [copy, setCopy] as const;
}

export function EmergencyScreen() {
  const me = useMe();
  const go = useGo();
  const [copy, setCopy] = useCopy();
  const loaded = useLoad(
    async () => {
      const data = await api.emergencyCard();
      await bringUpToDate(me.id, data.card).then(setCopy, () => undefined);
      return data;
    },
    t("en", "emergency.loadFailed"),
  );
  const { data, failed, reload } = loaded;

  // Without a connection, the number and the card come first, and then that it is a copy.
  if (failed && copy) {
    return (
      <Screen>
        <Copy copy={copy} />
        <LoadFailed message={failed} onRetry={() => void reload()} />
      </Screen>
    );
  }
  return (
    <Screen intro={t("en", "emergency.intro")}>
      <CallNumber country={me.country} />
      {failed ? (
        <LoadFailed message={failed} onRetry={() => void reload()} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <ToCheck {...data.toCheck} />
          {data.card ? (
            <Saved data={data} copy={copy} setCopy={setCopy} />
          ) : (
            <Empty text={t("en", "emergency.none")}>
              <Button label={t("en", "emergency.make")} onPress={() => go.to("EmergencyEdit")} />
            </Empty>
          )}
        </>
      )}
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "emergency.medicalId")}
      </Text>
    </Screen>
  );
}

/** Puts the newest card in place of the copy, if there is one. Gives the copy that is there now. */
export async function bringUpToDate(
  owner: string,
  card: EmergencyCard["card"],
): Promise<CardCopy | null> {
  const before = await readCardCopy();
  if (!before) return null;
  if (before.owner !== owner || !card) {
    await removeCardCopy();
    return null;
  }
  const copy = { owner, card };
  if (JSON.stringify(card) !== JSON.stringify(before.card)) {
    await writeCardCopy(copy, () => getUserId() === owner);
  }
  return copy;
}

/** That records from elsewhere are missing on the card until they are checked. */
export function ToCheck({ total, chosen }: EmergencyCard["toCheck"]) {
  if (total === 0) return null;
  return (
    <Card style={styles.gap}>
      {chosen > 0 ? <Text style={styles.strong}>{t("en", "emergency.toCheck.chosen")}</Text> : null}
      <Text>
        {total === 1
          ? t("en", "emergency.toCheck.one")
          : t("en", "emergency.toCheck.many", { count: total })}
      </Text>
      <Button
        look="second"
        role="link"
        label={t("en", "phone.card.check")}
        onPress={() => void openWebsite("/records/connect")}
      />
    </Card>
  );
}

function Saved({
  data: { card, choice, savedAt, candidates },
  copy,
  setCopy,
}: {
  data: EmergencyCard;
  copy: CardCopy | null | undefined;
  setCopy: (copy: CardCopy | null) => void;
}) {
  const go = useGo();
  if (!card || !choice || !savedAt) return null;
  const count = addedSince(choice, candidates, savedAt).length;
  // Not those that are over or deleted: the person did that themselves, and it looks right.
  const kept = onlyWithCandidates(choice, candidates).items;
  const isHidden = choice.items.some(
    (item) => candidates.some(({ id }) => id === item.id) && !kept.includes(item),
  );
  return (
    <>
      <Text style={styles.strong}>{t("en", "emergency.asShown")}</Text>
      <CardView card={card} />
      {count > 0 || isHidden ? (
        <Card style={styles.gap}>
          {count > 0 ? (
            <Text>
              {count === 1
                ? t("en", "emergency.new.one")
                : t("en", "emergency.new.many", { count })}
            </Text>
          ) : null}
          {isHidden ? <Text>{t("en", "emergency.hidden")}</Text> : null}
        </Card>
      ) : null}
      <Button
        look="second"
        label={t("en", "emergency.change")}
        onPress={() => go.to("EmergencyEdit")}
      />
      <Rows>
        <Row
          title={t("en", "emergency.code.title")}
          note={t("en", "emergency.code.about")}
          onPress={() => go.to("EmergencyCode")}
        />
      </Rows>
      {copy === undefined ? null : <OnThisPhone copy={copy} setCopy={setCopy} />}
    </>
  );
}

/** Keeps a copy of the card on this phone, or removes it. Only after they ask for it here. */
function OnThisPhone({
  copy,
  setCopy,
}: {
  copy: CardCopy | null;
  setCopy: (copy: CardCopy | null) => void;
}) {
  const { id } = useMe();
  const { withFreshAuth, freshAuth } = useFreshAuth();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function act(run: () => Promise<void>, failed: string) {
    setBusy(true);
    setSaid(null);
    setProblem(null);
    try {
      await run();
    } catch (err) {
      setProblem(whyFailed(err, failed));
    }
    setBusy(false);
  }
  const keep = () =>
    act(
      async () => {
        const kept = await withFreshAuth(() => api.keepEmergencyCard());
        if (!kept) return;
        const next = { owner: id, card: kept.result.card };
        await writeCardCopy(next, () => getUserId() === id);
        setCopy(next);
        setSaid(t("en", "phone.card.kept"));
      },
      t("en", "emergency.device.failed"),
    );
  const remove = () =>
    act(
      async () => {
        await removeCardCopy();
        setCopy(null);
        setSaid(t("en", "phone.card.removed"));
      },
      t("en", "phone.card.notRemoved"),
    );

  if (freshAuth) return freshAuth;
  return (
    <Part title={t("en", "emergency.device.title")}>
      <Said text={said} />
      <Problem text={problem} />
      {copy ? (
        <>
          {said ? null : <Text>{t("en", "phone.card.kept")}</Text>}
          <Text variant="bodySmall">{t("en", "emergency.device.upToDate")}</Text>
          <Text variant="bodySmall">{t("en", "phone.card.limits")}</Text>
          <Button
            look="second"
            label={t("en", "phone.card.remove")}
            busy={busy}
            onPress={() => void remove()}
          />
        </>
      ) : (
        <>
          <Text>{t("en", "phone.card.about")}</Text>
          <Text variant="bodySmall">{t("en", "emergency.device.warning")}</Text>
          <Text variant="bodySmall">{t("en", "phone.card.limits")}</Text>
          <Button label={t("en", "phone.card.keep")} busy={busy} onPress={() => void keep()} />
        </>
      )}
    </Part>
  );
}
