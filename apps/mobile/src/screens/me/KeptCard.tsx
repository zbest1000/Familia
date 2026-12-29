import { t } from "@familia/copy";
import { Text } from "@familia/ui-mobile";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { getUserId } from "../../lib/api";
import { readCardCopy, type CardCopy } from "../../lib/me/card-copy";
import { Button, Loading, Screen } from "../../ui";

import { CallNumber } from "./CallNumber";
import { CardView } from "./CardView";
import { styles } from "./parts";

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
    return <Button label={t("en", "phone.card.openOffline")} onPress={() => setIsOpen(true)} />;
  }
  return (
    <View style={{ gap: 16 }}>
      <Copy copy={copy} />
      <Button look="second" label={t("en", "phone.card.close")} onPress={() => setIsOpen(false)} />
    </View>
  );
}

/** The number to call, the card, and that this is only the copy of it. */
export function Copy({ copy: { card } }: { copy: CardCopy }) {
  return (
    <View style={{ gap: 16 }}>
      <CallNumber country={card.country} />
      <Text style={styles.strong}>{t("en", "phone.card.isCopy")}</Text>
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
