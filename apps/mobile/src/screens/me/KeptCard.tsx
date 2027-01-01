import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { FONTS } from "@familia/ui-mobile";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AccessibilityInfo, BackHandler, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getUserId } from "../../lib/api";
import { readCardCopy, type CardCopy } from "../../lib/me/card-copy";
import { datesIn } from "../../lib/me/dates";
import { useOpened } from "../../navigation/open-from";
import { colors, HEADER, ICONS, RoundButton, Screen, Text } from "../../ui";
import { Around } from "../../ui/page";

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

/**
 * The copy, on a page of its own, for where nothing else can be shown: without a connection, or for
 * an account that can't be used. There is no navigator there, so it brings its own way back, which
 * looks like the one of every other page and stays in sight. Back on an Android phone does the same.
 */
export function KeptCardScreen({ copy, onClose }: { copy: CardCopy; onClose: () => void }) {
  const { top, left } = useSafeAreaInsets();
  const title = t("en", "phone.home.emergency");
  const [inHeader, setInHeader] = useState<string | null>(null);
  const now = useRef(onClose);
  now.current = onClose;
  useEffect(() => {
    const button = BackHandler.addEventListener("hardwareBackPress", () => {
      now.current();
      return true;
    });
    return () => button.remove();
  }, []);
  // It takes the place of what was there, which a screen reader doesn't notice.
  useEffect(() => AccessibilityInfo.announceForAccessibility(title), [title]);
  const around = useMemo(() => ({ title, onUnderHeader: setInHeader }), [title]);
  return (
    <View style={styles.page}>
      <View
        style={[
          styles.header,
          { height: top + HEADER_HIGH, paddingTop: top, paddingLeft: left + space.s1 },
        ]}
      >
        <RoundButton
          hasEdge={false}
          icon={ICONS.back}
          label={t("en", "phone.card.close")}
          onPress={onClose}
        />
        {inHeader ? (
          // The page says it as its title. Here it is only for the eyes.
          <Text
            numberOfLines={1}
            // As the navigator does: an iPhone keeps it at one size.
            maxFontSizeMultiplier={Platform.OS === "ios" ? 1 : HEADER.largest}
            accessibilityElementsHidden
            importantForAccessibility="no"
            style={styles.inHeader}
          >
            {inHeader}
          </Text>
        ) : null}
      </View>
      <Around value={around}>
        <Screen parts>
          <Copy copy={copy} />
        </Screen>
      </Around>
    </View>
  );
}

/**
 * All that a page needs to show the copy: the number to call, and then the card. They are one part,
 * so that no page can have the card without the number. Neither asks a server for anything.
 */
export function Copy({ copy }: { copy: CardCopy }) {
  return (
    <View style={styles.parts}>
      <CallNumber country={copy.card.country} />
      <OnlyCard copy={copy} />
    </View>
  );
}

/**
 * The card, and above it that this is only the copy of it, and of when. Only for a page that has
 * `CallNumber` itself already: any other one takes `Copy`.
 */
export function OnlyCard({
  copy: { card },
  why,
}: {
  copy: CardCopy;
  /** Why it is not the card itself, and what to do about it. */
  why?: ReactNode;
}) {
  const { moment } = datesIn(card.country);
  return (
    <View style={styles.copy}>
      {why}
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

type OpenCard = {
  open: (copy: CardCopy) => void;
  /** They had it open already, so they have waited long enough for whatever is below it. */
  wasOpen: boolean;
};
const OpenCard = createContext<OpenCard | null>(null);

/** Opens the card over whatever is there. Only for what is inside `KeptCardOver`. */
export function useOpenCard(): OpenCard {
  const over = useContext(OpenCard);
  if (!over) throw new Error("There is no KeptCardOver around this");
  return over;
}

/**
 * Holds the open card above the pages that it can be opened from. While the app asks who is signed
 * in, those pages take each other's place, and that must not take the card, or the number to call,
 * away from someone who is reading it. It goes when they close it, and when they are signed out.
 */
export function KeptCardOver({ children }: { children: ReactNode }) {
  const [card, setCard] = useState<{ copy: CardCopy | null; wasOpen: boolean }>({
    copy: null,
    wasOpen: false,
  });
  const over = useMemo(
    () => ({ wasOpen: card.wasOpen, open: (copy: CardCopy) => setCard({ copy, wasOpen: true }) }),
    [card.wasOpen],
  );
  if (card.copy) {
    const close = () => setCard({ copy: null, wasOpen: true });
    return (
      <>
        <KeptCardScreen copy={card.copy} onClose={close} />
        <WhileOpen onClose={close} />
      </>
    );
  }
  return <OpenCard value={over}>{children}</OpenCard>;
}

/** What a widget or Siri opens while the card covers everything else. */
function WhileOpen({ onClose }: { onClose: () => void }) {
  useOpened((page) => {
    if (page === "card") return true;
    // Whatever comes from below the card opens it.
    onClose();
    return false;
  });
  return null;
}

/**
 * Where the app can't show the pages of the person, a widget or Siri still opens the copy of their
 * card, if they keep one. `waitsFirst`: the app is about to know more, so the card itself may come.
 */
export function OpensCopy({ waitsFirst = false }: { waitsFirst?: boolean }) {
  const copy = useKeptCard();
  const isLong = useIsLong();
  return copy && (isLong || !waitsFirst) ? <OpensThis copy={copy} /> : null;
}
function OpensThis({ copy }: { copy: CardCopy }) {
  const { open } = useOpenCard();
  useOpened((page) => {
    if (page !== "card") return false;
    open(copy);
    return true;
  });
  return null;
}

/** As high as the header of the navigator. */
const HEADER_HIGH = Platform.OS === "ios" ? HEADER.height.ios : HEADER.height.android;

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  header: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  inHeader: { flexShrink: 1, fontFamily: FONTS.medium, fontSize: HEADER.fontSize },
  parts: { gap: space.s7 },
  copy: { gap: space.s3 },
  near: { gap: space.s1 },
});
