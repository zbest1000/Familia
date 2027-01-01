import { t } from "@familia/copy";
import { addedSince, onlyWithCandidates, type EmergencyCandidate } from "@familia/domain";
import { isTeen } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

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
  Empty,
  ICONS,
  IntoView,
  KindIcon,
  Note,
  Part,
  Problem,
  Row,
  Rows,
  Said,
  Screen,
  Signed,
  Text,
  useLargeText,
  WhenLoaded,
  Whole,
} from "../../ui";

import { CallNumber } from "./CallNumber";
import { CardView } from "./CardView";
import { OnlyCard, useIsLong } from "./KeptCard";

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
  // Once it had to stand in for the card, it stays until there is a newer one, also while they try again.
  const [standsIn, setStandsIn] = useState(false);
  useEffect(() => {
    if (failed || isLong) setStandsIn(true);
  }, [failed, isLong]);

  return (
    <Screen head="compact" parts>
      <View style={styles.call}>
        <CallNumber country={me.country} />
      </View>
      {isTeen(me) ? <Text>{t("en", "teen.emergency.guardianSees")}</Text> : null}
      {copy && !data && (failed || standsIn) ? (
        <OnlyCard copy={copy} why={<WhyCopy failed={failed} onRetry={() => void reload()} />} />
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

/** One quiet line above the copy: whether the app still tries, or how to try again. */
function WhyCopy({ failed, onRetry }: { failed: string | null; onRetry: () => void }) {
  if (!failed) {
    return (
      <View accessible accessibilityLiveRegion="polite">
        <Text emphasis="secondary">{t("en", "phone.help.stillLoading")}</Text>
      </View>
    );
  }
  return (
    <View>
      <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Signed lines={ICONS.noConnection} text={failed} />
      </View>
      <Button look="quiet" label={t("en", "page.tryAgain")} onPress={onRetry} />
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

const ADDED = [
  ["allergy", "phone.help.added.allergy", "phone.help.added.allergies"],
  ["medication", "phone.help.added.medication", "phone.help.added.medications"],
  ["condition", "phone.help.added.condition", "phone.help.added.conditions"],
] as const;

/** Of what kind the records are that came later, such as "one allergy and 2 medications". */
function whatWasAdded(added: EmergencyCandidate[]): string {
  const what = ADDED.flatMap(([kind, one, many]) => {
    const count = added.filter((record) => record.kind === kind).length;
    return count === 0 ? [] : [count === 1 ? t("en", one) : t("en", many, { count })];
  });
  const more = what.pop() ?? "";
  const some = what.join(", ");
  return some ? t("en", "phone.help.added.and", { some, more }) : more;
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
  const added = addedSince(choice, candidates, savedAt);
  const count = added.length;
  // Not those that are over or deleted: the person did that themselves, and it looks right.
  const kept = onlyWithCandidates(choice, candidates).items;
  const isHidden = choice.items.some(
    (item) => candidates.some(({ id }) => id === item.id) && !kept.includes(item),
  );
  return (
    <>
      <ToCheck {...toCheck} />
      {count > 0 || isHidden ? (
        <Note>
          {count > 0 ? (
            <Text>
              {t("en", count === 1 ? "phone.help.added.one" : "phone.help.added.many", {
                what: whatWasAdded(added),
              })}
            </Text>
          ) : null}
          {isHidden ? <Text>{t("en", "emergency.hidden")}</Text> : null}
          <Button
            look="second"
            icon={ICONS.change}
            label={t("en", "emergency.change")}
            onPress={() =>
              // To the records, with the lists open that have something new.
              go.to("EmergencyEdit", { added: [...new Set(added.map(({ kind }) => kind))] })
            }
          />
        </Note>
      ) : null}
      <Part title={t("en", "phone.help.yourCard")}>
        <Text emphasis="secondary">{t("en", "phone.help.yourCard.about")}</Text>
        <CardView card={card} />
        <Button
          look="second"
          icon={ICONS.change}
          label={t("en", "emergency.change")}
          onPress={() => go.to("EmergencyEdit")}
        />
      </Part>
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
  /** What they just did here. The page then shows it with the title of this part. */
  const [did, setDid] = useState<"kept" | "removed" | null>(null);
  const isLarge = useLargeText();
  const [problem, setProblem] = useState<string | null>(null);

  async function act(run: () => Promise<void>, failed: string) {
    setBusy(true);
    setDid(null);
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
        setDid("kept");
        // It stands there from now on, with its own sign, so it is only read aloud once.
        AccessibilityInfo.announceForAccessibility(t("en", "phone.card.kept"));
      },
      t("en", "emergency.device.failed"),
    );
  const remove = () =>
    act(
      async () => {
        await removeCardCopy();
        setCopy(null);
        setDid("removed");
      },
      t("en", "phone.card.notRemoved"),
    );

  if (freshAuth) return freshAuth;
  return (
    <Whole>
      <Part title={t("en", "phone.help.onPhone")}>
        {copy ? (
          <>
            <IntoView key={did} stays={did !== "kept"}>
              <View style={[styles.kept, isLarge && styles.atFirstLine]}>
                <KindIcon kind="done" size={36} />
                <View style={styles.words}>
                  <Text strong>{t("en", "phone.card.kept")}</Text>
                </View>
              </View>
            </IntoView>
            <Text>{t("en", "emergency.device.upToDate")}</Text>
            <Text>{t("en", "phone.lock.card.noPin")}</Text>
          </>
        ) : (
          <>
            {did === "removed" ? (
              <IntoView>
                <Said text={t("en", "phone.card.removed")} />
              </IntoView>
            ) : null}
            <Text>{t("en", "phone.card.about")}</Text>
            <Text>{t("en", "emergency.device.warning")}</Text>
            <Text>{t("en", "phone.lock.card.noPin")}</Text>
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
    </Whole>
  );
}

const styles = StyleSheet.create({
  // Together with the head, as far from the title as anything else on a page.
  call: { paddingTop: space.s2 },
  part: { gap: space.s4 },
  kept: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  // Beside several lines, the sign belongs to the first one.
  atFirstLine: { alignItems: "flex-start" },
  words: { flexShrink: 1 },
});
