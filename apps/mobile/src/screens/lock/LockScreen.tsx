import { t } from "@familia/copy";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { AppState, Platform } from "react-native";

import { setNeeded } from "../../../modules/lock";
import { getUserId } from "../../lib/api";
import { readLock, tryPin, tryQuick, type LockView } from "../../lib/lock/lock";
import { Button, Foot, ICONS } from "../../ui";
import { OpensCopy, useKeptCard, useOpenCard } from "../me/KeptCard";

import { AskPin } from "./AskPin";
import { ForgotPin } from "./ForgotPin";
import { LockFrame } from "./LockFrame";
import { iconOfQuick, useQuickName, wordsOfQuick } from "./quick-words";

/** How high the two ways on are below the pad, with what is between them. */
const FORGOT_HIGH = 48;
const CARD_HIGH = 56;

/**
 * The phone asks by itself once each time that the app comes to the front. Its own question can look
 * like leaving and coming back, and then it must not ask again.
 */
function useAsksByItself(isOn: boolean): () => void {
  const now = useRef(isOn);
  now.current = isOn;
  const isAsking = useRef(false);
  const ask = useRef(() => {
    if (isAsking.current) return;
    isAsking.current = true;
    void tryQuick().finally(() => (isAsking.current = false));
  });
  useEffect(() => {
    let hasAsked = false;
    const look = () => {
      if (hasAsked || !now.current || AppState.currentState !== "active") return;
      hasAsked = true;
      ask.current();
    };
    look();
    const phone = AppState.addEventListener("change", (state) => {
      if (state === "background" && !isAsking.current) hasAsked = false;
      if (state === "active") look();
    });
    return () => phone.remove();
  }, []);
  return ask.current;
}

/** "Enter your PIN", and nothing that says whose phone it is. */
export function LockScreen({ view }: { view: Extract<LockView, { is: "locked" }> }) {
  const name = useQuickName();
  const ask = useAsksByItself(view.quick);
  // There is nothing to cover here, and the cover would flicker behind the question of the phone.
  useLayoutEffect(() => {
    setNeeded(false);
    return () => setNeeded(true);
  }, []);
  const card = useCardButton();
  // If the last face was removed, the phone may name nothing any more.
  const changed = name ?? (Platform.OS === "ios" ? "faceId" : "android");
  return (
    <>
      <AskPin
        title={t("en", "phone.lock.title")}
        says={view.quickChanged ? { text: t("en", `phone.lock.changed.${changed}`) } : null}
        check={tryPin}
        quick={
          view.quick && name
            ? { label: wordsOfQuick(name), icon: iconOfQuick(name), onPress: ask }
            : undefined
        }
        waysHigh={FORGOT_HIGH + (card ? CARD_HIGH : 0)}
        ways={
          <>
            {card}
            <ForgotPin />
          </>
        }
      />
      <OpensCopy />
    </>
  );
}

/** The phone gives nothing to check a PIN against, so there is no pad. */
export function CantReadScreen() {
  const card = useCardButton();
  const again = () => {
    const person = getUserId();
    if (person) void readLock(person);
  };
  return (
    <>
      <LockFrame
        title={t("en", "phone.lock.cantRead")}
        line={{ text: t("en", "phone.lock.cantRead.about") }}
        ways={
          <>
            {card}
            <ForgotPin />
          </>
        }
        foot={
          <Foot isPlain>
            <Button label={t("en", "page.tryAgain")} onPress={again} />
          </Foot>
        }
      />
      <OpensCopy />
    </>
  );
}

/** Help comes before everything else. Without a copy there is nothing, also no word about it. */
function useCardButton(): ReactNode {
  const copy = useKeptCard();
  const { open } = useOpenCard();
  if (!copy) return null;
  return (
    <Button
      look="second"
      compact
      icon={ICONS.emergency}
      label={t("en", "phone.home.emergency")}
      onPress={() => open(copy)}
      style={{ alignSelf: "center" }}
    />
  );
}
