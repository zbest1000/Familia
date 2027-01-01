import { t } from "@familia/copy";
import { mayHaveWorked } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useRef, useState } from "react";
import { AccessibilityInfo, Share, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { errand } from "../../lib/lock/away";
import { useDates } from "../../lib/me/dates";
import { useFreshAuth } from "../../lib/me/fresh-auth";
import { useLoad } from "../../lib/use-load";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import {
  Button,
  Buttons,
  Empty,
  Fact,
  Facts,
  IntoView,
  Part,
  Problem,
  Said,
  Screen,
  Text,
  WhenLoaded,
} from "../../ui";

import { CardFrame, CardView } from "./CardView";
import { AskFirst } from "./parts";
import { QrCode } from "./QrCode";

import type { EmergencyView } from "@familia/domain";
import type { EmergencyLink } from "@familia/sdk";

/** After a lost answer the code can be on or off. Nobody may believe that it is off if it isn't. */
const why = (err: unknown) =>
  whyNotSurelySaved(err, {
    failed: t("en", "emergency.code.failed"),
    unsure: t("en", "phone.help.code.unsure"),
  });

/** What they asked for when the answer was lost, and which code there was before. */
type Asked = { want: "on" | "off"; before: string | null };

/** Whether it surely worked. If all is as before, it may still be on its way: nobody knows. */
const isDone = ({ want, before }: Asked, link: EmergencyLink["link"]) =>
  want === "off" ? link === null : link !== null && link.createdAt !== before;

/** The code that opens the card for anyone: on, off, what it opens, and when it was used. */
export function EmergencyCodeScreen() {
  const { withFreshAuth, freshAuth } = useFreshAuth();
  /** Only here, and only until the screen is left: it can't be shown again. */
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  /** What the API said last. Undefined while it hasn't answered. */
  const seen = useRef<EmergencyLink["link"]>(undefined);
  /** What the code became here, until the page has loaded that too. It may not be able to. */
  const [became, setBecame] = useState<EmergencyLink["link"]>();
  const loaded = useLoad(
    async () => {
      const [link, { card }] = await Promise.all([api.emergencyLink(), api.shownEmergencyCard()]);
      seen.current = link.link;
      setBecame(undefined);
      return { ...link, card };
    },
    t("en", "emergency.loadFailed"),
  );

  const linkNow = became === undefined ? (loaded.data?.link ?? null) : became;

  /**
   * After a lost answer it looks what became of it. Until that is sure, the page says neither that
   * the code is on nor that it is off, and doesn't show the old one, which may open nothing.
   */
  async function lookAfter(err: unknown, want: Asked["want"]) {
    if (!mayHaveWorked(err)) throw err;
    const now: Asked = { want, before: linkNow?.createdAt ?? null };
    setUrl(null);
    setSaid(null);
    setAsked(now);
    seen.current = undefined;
    await loaded.refresh();
    if (seen.current === undefined || !isDone(now, seen.current)) throw err;
    setAsked(null);
    setSaid(t("en", want === "on" ? "phone.help.code.missed" : "emergency.code.turnedOff"));
  }

  /** Turns it on or replaces it. */
  async function make() {
    setSaid(null);
    let made;
    try {
      made = await withFreshAuth(() => api.turnOnEmergencyLink());
    } catch (err) {
      return lookAfter(err, "on");
    }
    if (!made) return;
    setAsked(null);
    setBecame({ createdAt: made.result.createdAt });
    setUrl(made.result.url);
    setSaid(t("en", "emergency.code.turnedOn"));
    await loaded.reload();
  }
  async function onTurnOn() {
    setBusy(true);
    setProblem(null);
    try {
      await make();
    } catch (err) {
      const words = why(err);
      // What nobody knows stays on the page by itself: see `isUnsure`.
      if (!mayHaveWorked(err)) setProblem(words);
      AccessibilityInfo.announceForAccessibility(words);
    }
    setBusy(false);
  }
  async function onTurnOff() {
    setSaid(null);
    try {
      await api.turnOffEmergencyLink();
    } catch (err) {
      return lookAfter(err, "off");
    }
    setAsked(null);
    setBecame(null);
    setUrl(null);
    setSaid(t("en", "emergency.code.turnedOff"));
    await loaded.reload();
  }

  return (
    <Screen intro={t("en", "emergency.code.intro")}>
      {freshAuth}
      <View style={freshAuth ? styles.away : styles.parts}>
        <WhenLoaded of={loaded}>
          {({ openings, card }) => {
            const isUnsure = asked !== null && !isDone(asked, linkNow);
            return (
              <>
                <View style={styles.part}>
                  {said || isUnsure ? (
                    // They may have pressed far below it, under the code or in a sheet.
                    <IntoView key={[isUnsure, said, url].join()}>
                      <View style={styles.part}>
                        <Said text={said} />
                        <Problem
                          isUnsure
                          text={isUnsure ? t("en", "phone.help.code.unsure") : null}
                        />
                      </View>
                    </IntoView>
                  ) : null}
                  <Problem text={problem} />
                  {linkNow ? (
                    <On
                      since={isUnsure ? null : linkNow.createdAt}
                      url={url}
                      isSaid={said !== null}
                      onReplace={make}
                      onTurnOff={onTurnOff}
                    />
                  ) : card ? (
                    <>
                      {/* After it was switched off, that is above already. */}
                      {said || isUnsure ? null : <Text>{t("en", "emergency.code.off")}</Text>}
                      <Button
                        label={t("en", "emergency.code.turnOn")}
                        busy={busy}
                        onPress={() => void onTurnOn()}
                      />
                    </>
                  ) : (
                    <NeedsCard />
                  )}
                </View>
                <Openings times={openings} />
                {card ? <Seen card={card} /> : null}
              </>
            );
          }}
        </WhenLoaded>
      </View>
    </Screen>
  );
}

function NeedsCard() {
  const go = useGo();
  return (
    <Empty kind="emergency" text={t("en", "emergency.code.needsCard")}>
      <Button label={t("en", "emergency.make")} onPress={() => go.to("EmergencyEdit")} />
    </Empty>
  );
}

function On({
  since,
  url,
  isSaid,
  onReplace,
  onTurnOff,
}: {
  /** Null if nobody knows whether this one still works. */
  since: string | null;
  url: string | null;
  /** The page says already why there is no code to see. */
  isSaid: boolean;
  onReplace: () => Promise<void>;
  onTurnOff: () => Promise<void>;
}) {
  const { moment } = useDates();
  return (
    <>
      {url ? (
        <NewCode url={url} />
      ) : since ? (
        <>
          <Text strong>{t("en", "phone.help.code.on", { time: moment(since) })}</Text>
          {isSaid ? null : <Text emphasis="secondary">{t("en", "emergency.code.once")}</Text>}
        </>
      ) : null}
      <Buttons>
        <AskFirst
          still
          open={t("en", "emergency.code.replace")}
          title={t("en", "emergency.code.replace.sure")}
          text={t("en", "emergency.code.replace.means")}
          yes={t("en", "emergency.code.replace")}
          no={t("en", "emergency.code.keep")}
          why={why}
          onYes={onReplace}
        />
        <AskFirst
          still
          open={t("en", "phone.help.code.turnOff")}
          title={t("en", "phone.help.code.turnOff.sure")}
          text={t("en", "emergency.code.turnOff.means")}
          yes={t("en", "phone.help.code.turnOff")}
          no={t("en", "phone.help.code.keepOn")}
          why={why}
          onYes={onTurnOff}
        />
      </Buttons>
    </>
  );
}

/** The code itself, right after it was made. */
function NewCode({ url }: { url: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  async function onShare() {
    setProblem(null);
    try {
      await errand(() => Share.share({ message: url }));
    } catch {
      setProblem(t("en", "phone.card.shareFailed"));
    }
  }
  return (
    <>
      {/* Above the code, so that both are seen at once: no button can save the code itself. */}
      <Text>{t("en", "phone.help.code.screenshot")}</Text>
      <CardFrame>
        <QrCode text={url} label={t("en", "emergency.code.label")} />
      </CardFrame>
      <Text>{t("en", "phone.help.code.linkMeans")}</Text>
      <Button label={t("en", "phone.card.share")} onPress={() => void onShare()} />
      <Problem text={problem} />
      <Facts>
        <Fact copies name={t("en", "emergency.code.link")} value={url} />
      </Facts>
    </>
  );
}

function Openings({ times }: { times: string[] }) {
  const { moment } = useDates();
  return (
    <Part title={t("en", "emergency.code.openings")}>
      <Text emphasis="secondary">
        {t(
          "en",
          times.length === 0 ? "emergency.code.openings.none" : "emergency.code.openings.about",
        )}
      </Text>
      {times.length > 0 ? (
        <Facts>
          {times.map((time, at) => (
            <Text key={at}>{moment(time)}</Text>
          ))}
        </Facts>
      ) : null}
    </Part>
  );
}

/** The card that the code opens, or would. */
function Seen({ card }: { card: EmergencyView }) {
  return (
    <Part title={t("en", "phone.help.seen")}>
      <CardView card={card} />
    </Part>
  );
}

const styles = StyleSheet.create({
  away: { display: "none" },
  parts: { gap: space.s7 },
  part: { gap: space.s4 },
});
