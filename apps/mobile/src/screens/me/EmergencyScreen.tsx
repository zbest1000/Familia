import { t } from "@familia/copy";
import { addedSince, onlyWithCandidates } from "@familia/domain";
import { isTeen } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { api, getUserId } from "../../lib/api";
import { removeCardCopy, writeCardCopy, type CardCopy } from "../../lib/me/card-copy";
import { copyOf, followCard, takeTurn } from "../../lib/me/follow-card";
import { useFreshAuth } from "../../lib/me/fresh-auth";
import { useMe } from "../../lib/signed-in";
import { useLoad } from "../../lib/use-load";
import { openWebsite } from "../../lib/website";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Card,
  Empty,
  ICONS,
  KindIcon,
  Loading,
  LoadFailed,
  Part,
  Problem,
  Row,
  Rows,
  Said,
  SavedAlready,
  Screen,
  Text,
  useFindable,
  WhenLoaded,
} from "../../ui";
import { usePage } from "../../ui/page";

import { CallNumber } from "./CallNumber";
import { CardView } from "./CardView";
import { Copy, useIsLong } from "./KeptCard";

import type { EmergencyCard } from "@familia/sdk";

/** The copy on this phone. Undefined until it was looked for. */
function useCopy() {
  const { id } = useMe();
  const [copy, setCopy] = useState<CardCopy | null | undefined>(undefined);
  useEffect(() => {
    void copyOf(id).then(setCopy);
  }, [id]);
  return [copy, setCopy] as const;
}

/**
 * The number to call comes first, and stays where it is whatever loads or fails below it. The card
 * is next. Nothing here moves.
 */
export function EmergencyScreen() {
  const me = useMe();
  const go = useGo();
  const [copy, setCopy] = useCopy();
  const isLong = useIsLong();
  const loaded = useLoad(
    async () => {
      const turn = takeTurn();
      const data = await api.emergencyCard();
      setCopy(await followCard(me.id, data.card, turn));
      return data;
    },
    t("en", "emergency.loadFailed"),
  );
  const { data, failed, reload } = loaded;

  return (
    <Screen head="compact" parts>
      <CallNumber country={me.country} />
      {isTeen(me) ? <Text>{t("en", "teen.emergency.guardianSees")}</Text> : null}
      {copy && (failed || (!data && isLong)) ? (
        // Without a connection, or with a bad one, the card comes before what went wrong.
        <>
          <Copy copy={copy} />
          {failed ? <LoadFailed message={failed} onRetry={() => void reload()} /> : <Loading />}
        </>
      ) : (
        <WhenLoaded of={loaded}>
          {(data) =>
            data.card ? (
              <Made data={data} copy={copy} setCopy={setCopy} />
            ) : (
              <View style={styles.part}>
                <ToCheck {...data.toCheck} />
                <Empty kind="emergency" text={t("en", "emergency.none")}>
                  <Text emphasis="secondary">{t("en", "emergency.intro")}</Text>
                  <Button
                    label={t("en", "emergency.make")}
                    onPress={() => go.to("EmergencyEdit")}
                  />
                </Empty>
              </View>
            )
          }
        </WhenLoaded>
      )}
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "emergency.medicalId")}
      </Text>
    </Screen>
  );
}

/** Something they should know about the card, on a quiet ground. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <Card tone="soft" style={styles.note}>
      {children}
    </Card>
  );
}

/**
 * The question whether a form that was saved before is a change or another one. The button that they
 * pressed goes away for it, so the page goes to the question. It is at the end of the form: nothing
 * moves under their fingers if they go on typing and it goes away.
 */
export function AskIfSaved({ form }: Parameters<typeof SavedAlready>[0]) {
  return form.savedAlready ? (
    <InView>
      <SavedAlready form={form} />
    </InView>
  ) : null;
}

/** What it says is read aloud by the form itself. */
function InView({ children }: { children: ReactNode }) {
  const name = "saved already";
  const box = useFindable(name, "", () => {});
  const { showField } = usePage();
  const isThere = useRef(false);
  useEffect(() => {
    if (isThere.current) return;
    isThere.current = true;
    showField(name, "");
  }, [showField]);
  return (
    <View ref={box} collapsable={false}>
      {children}
    </View>
  );
}

/** That records from elsewhere are missing on the card until they are checked. */
export function ToCheck({ total, chosen }: EmergencyCard["toCheck"]) {
  if (total === 0) return null;
  return (
    <Note>
      {chosen > 0 ? <Text strong>{t("en", "emergency.toCheck.chosen")}</Text> : null}
      <Text>
        {total === 1
          ? t("en", "emergency.toCheck.one")
          : t("en", "emergency.toCheck.many", { count: total })}
      </Text>
      <Button
        look="second"
        role="link"
        icon={ICONS.website}
        label={t("en", "phone.card.check")}
        onPress={() => void openWebsite("/records/connect")}
      />
    </Note>
  );
}

/** What was made: the card, what is not on it, and what they can do with it. */
function Made({
  data: { card, choice, savedAt, candidates, toCheck },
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
      <View style={styles.part}>
        <ToCheck {...toCheck} />
        {count > 0 || isHidden ? (
          <Note>
            {count > 0 ? (
              <Text>
                {count === 1
                  ? t("en", "emergency.new.one")
                  : t("en", "emergency.new.many", { count })}
              </Text>
            ) : null}
            {isHidden ? <Text>{t("en", "emergency.hidden")}</Text> : null}
          </Note>
        ) : null}
        <Text emphasis="secondary">{t("en", "emergency.asShown")}</Text>
        <CardView card={card} />
        <Button
          look="second"
          icon={ICONS.change}
          label={t("en", "emergency.change")}
          onPress={() => go.to("EmergencyEdit")}
        />
      </View>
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
    <Part title={t("en", "phone.help.onPhone")}>
      {copy ? (
        <>
          <View style={styles.kept}>
            <KindIcon kind="done" size={36} />
            <View style={styles.words}>
              {said ? <Said text={said} /> : <Text strong>{t("en", "phone.card.kept")}</Text>}
            </View>
          </View>
          <Text>{t("en", "emergency.device.upToDate")}</Text>
        </>
      ) : (
        <>
          <Said text={said} />
          <Text>{t("en", "phone.card.about")}</Text>
          <Text>{t("en", "emergency.device.warning")}</Text>
        </>
      )}
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "phone.card.limits")}
      </Text>
      <Problem text={problem} />
      <Button
        look="second"
        label={t("en", copy ? "phone.card.remove" : "phone.card.keep")}
        busy={busy}
        onPress={() => void (copy ? remove() : keep())}
      />
    </Part>
  );
}

const styles = StyleSheet.create({
  part: { gap: space.s4 },
  note: { gap: space.s3 },
  kept: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  words: { flexShrink: 1 },
});
