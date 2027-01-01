import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, View, type Text as RNText } from "react-native";

import { makePin, turnQuick } from "../../lib/lock/lock";
import { canQuick, type QuickName } from "../../lib/lock/quick";
import { Button, Foot, Icon, Problem, readFrom, Screen } from "../../ui";
import { SignOutButton } from "../SignOutButton";

import { CARD_HIGH, useCardButton } from "./card-button";
import { ChoosePin } from "./ChoosePin";
import { iconOfQuick, wordsOfQuick } from "./quick-words";

/** One way on below the pad, and a hint above it. */
const WAYS_HIGH = 80;

/**
 * Right after signing in, before any page with health data: a PIN, and then the quick way, if the
 * phone has one. `onDone` comes at the end of both, and only if a PIN is kept.
 */
export function MakePinScreen({ person, onDone }: { person: string; onDone: () => void }) {
  const card = useCardButton();
  const keepsCard = card !== null;
  const [offer, setOffer] = useState<QuickName | "cardOnly" | null>(null);
  /** Turning on the quick way needs it. It goes with this page. */
  const made = useRef("");
  if (offer) {
    return (
      <Offer
        quick={offer === "cardOnly" ? null : offer}
        keepsCard={keepsCard}
        pin={made.current}
        onDone={onDone}
      />
    );
  }
  return (
    <ChoosePin
      title={t("en", "phone.lock.make")}
      about={t("en", "phone.lock.make.about")}
      keep={async (pin) => {
        await makePin(person, pin);
        made.current = pin;
        const quick = await canQuick();
        if (quick ?? keepsCard) setOffer(quick ?? "cardOnly");
        else onDone();
      }}
      // Nobody has to make a good PIN first, and then enter it twice, while they need help.
      card={card}
      waysHigh={WAYS_HIGH + (card ? CARD_HIGH : 0)}
      ways={<SignOutButton look="quiet" />}
    />
  );
}

/** The quick way, and once that the kept card needs no PIN. With a way out of each. */
function Offer({
  quick,
  keepsCard,
  pin,
  onDone,
}: {
  quick: QuickName | null;
  keepsCard: boolean;
  pin: string;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const heading = useRef<RNText>(null);
  useEffect(() => readFrom(heading), []);

  async function turnOn() {
    setBusy(true);
    setFailed(false);
    const { is } = await turnQuick(true, pin);
    setBusy(false);
    if (is === "right") return onDone();
    setFailed(true);
    AccessibilityInfo.announceForAccessibility(t("en", "phone.lock.offer.failed"));
  }
  const card = keepsCard ? t("en", "phone.lock.cardOpens") : null;
  return (
    <Screen
      is="alone"
      head="none"
      foot={
        <Foot isPlain>
          {quick ? (
            <>
              <Button label={wordsOfQuick(quick)} busy={busy} onPress={() => void turnOn()} />
              <Button
                look="quiet"
                label={t("en", "action.notNow")}
                disabled={busy}
                onPress={onDone}
                style={styles.middle}
              />
            </>
          ) : (
            <Button label={t("en", "phone.day.done")} onPress={onDone} />
          )}
        </Foot>
      }
    >
      <View style={styles.words}>
        {quick ? <Icon lines={iconOfQuick(quick)} size={48} /> : null}
        <Text ref={heading} variant={quick ? "h1" : "h2"} accessibilityRole="header">
          {quick ? t("en", `phone.lock.offer.${quick}`) : t("en", "phone.home.emergency")}
        </Text>
        {quick ? (
          <>
            <Text>{t("en", "phone.lock.offer.about")}</Text>
            <Text emphasis="secondary">{t("en", `phone.lock.who.${quick}`)}</Text>
          </>
        ) : null}
        {card ? <Text emphasis={quick ? "secondary" : "primary"}>{card}</Text> : null}
        <Problem text={hasFailed ? t("en", "phone.lock.offer.failed") : null} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  words: { gap: space.s4, paddingTop: space.s7 },
  middle: { alignSelf: "center" },
});
