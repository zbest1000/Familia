import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { getUserId } from "../../lib/api";
import { readCardCopy, type CardCopy } from "../../lib/me/card-copy";
import { datesIn } from "../../lib/me/dates";
import { Button, ICONS, Loading, Screen, Text } from "../../ui";

import { CallNumber } from "./CallNumber";
import { CardView } from "./CardView";

/** The copy on this phone, if it is of the person who is signed in. It asks no server. */
export function useKeptCard(): CardCopy | null {
  const [copy, setCopy] = useState<CardCopy | null>(null);
  useEffect(() => {
    let isHere = true;
    void readCardCopy().then((found) => {
      if (isHere && found && found.owner === getUserId()) setCopy(found);
    });
    return () => {
      isHere = false;
    };
  }, []);
  return copy;
}

/** For where nothing else can be shown: a button that opens the copy, if there is one. */
export function KeptCard() {
  const copy = useKeptCard();
  const [isOpen, setIsOpen] = useState(false);
  if (!copy) return null;
  if (!isOpen) {
    return (
      <Button
        icon={ICONS.emergency}
        label={t("en", "phone.card.openOffline")}
        onPress={() => setIsOpen(true)}
      />
    );
  }
  return (
    <View style={styles.parts}>
      <CallNumber country={copy.card.country} />
      <Copy copy={copy} />
      <Button look="second" label={t("en", "phone.card.close")} onPress={() => setIsOpen(false)} />
    </View>
  );
}

/** The card, and above it that this is only the copy of it, and of when. */
export function Copy({ copy: { card } }: { copy: CardCopy }) {
  const { moment } = datesIn(card.country);
  return (
    <View style={styles.copy}>
      <View style={styles.near}>
        <Text strong>{t("en", "phone.card.isCopy")}</Text>
        <Text emphasis="secondary">
          {t("en", "emergency.card.updated", { time: moment(card.updatedAt) })}
        </Text>
      </View>
      <CardView card={card} />
    </View>
  );
}

const SOON_MS = 3000;

/** Whether the person waits for long already, so that the copy is better than nothing. */
export function useIsLong(): boolean {
  const [isLong, setIsLong] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsLong(true), SOON_MS);
    return () => clearTimeout(timer);
  }, []);
  return isLong;
}

/** While the app asks who is signed in. With a bad connection that can take a minute. */
export function LoadingOrCard() {
  const isLong = useIsLong();
  if (!isLong) return <Loading />;
  return (
    <Screen is="alone">
      <Loading />
      <KeptCard />
    </Screen>
  );
}

const styles = StyleSheet.create({
  parts: { gap: space.s7 },
  copy: { gap: space.s3 },
  near: { gap: space.s1 },
});
