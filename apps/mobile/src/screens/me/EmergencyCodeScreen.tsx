import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { Share, StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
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

/** After a lost answer the code can be on or off. Nobody may believe that it is off if it isn't. */
const why = (err: unknown) =>
  whyNotSurelySaved(err, {
    failed: t("en", "emergency.code.failed"),
    unsure: t("en", "phone.help.code.unsure"),
  });

/** The code that opens the card for anyone: on, off, what it opens, and when it was used. */
export function EmergencyCodeScreen() {
  const { withFreshAuth, freshAuth } = useFreshAuth();
  /** Only here, and only until the screen is left: it can't be shown again. */
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const loaded = useLoad(
    async () => {
      const [link, { card }] = await Promise.all([api.emergencyLink(), api.shownEmergencyCard()]);
      return { ...link, card };
    },
    t("en", "emergency.loadFailed"),
  );

  /** Turns it on or replaces it. */
  async function make() {
    setSaid(null);
    const made = await withFreshAuth(() => api.turnOnEmergencyLink());
    if (!made) return;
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
      setProblem(why(err));
    }
    setBusy(false);
  }
  async function onTurnOff() {
    await api.turnOffEmergencyLink();
    setUrl(null);
    setSaid(t("en", "emergency.code.turnedOff"));
    await loaded.reload();
  }

  return (
    <Screen intro={t("en", "emergency.code.intro")}>
      {freshAuth}
      <View style={freshAuth ? styles.away : styles.parts}>
        <WhenLoaded of={loaded}>
          {({ link, openings, card }) => (
            <>
              <View style={styles.part}>
                <Said text={said} />
                <Problem text={problem} />
                {link ? (
                  <On since={link.createdAt} url={url} onReplace={make} onTurnOff={onTurnOff} />
                ) : card ? (
                  <>
                    {/* After it was switched off, that is above already. */}
                    {said ? null : <Text>{t("en", "emergency.code.off")}</Text>}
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
          )}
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
  onReplace,
  onTurnOff,
}: {
  since: string;
  url: string | null;
  onReplace: () => Promise<void>;
  onTurnOff: () => Promise<void>;
}) {
  const { moment } = useDates();
  return (
    <>
      {url ? (
        <NewCode url={url} />
      ) : (
        <>
          <Text strong>{t("en", "emergency.code.on", { time: moment(since) })}</Text>
          <Text emphasis="secondary">{t("en", "emergency.code.once")}</Text>
        </>
      )}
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
          open={t("en", "emergency.code.turnOff")}
          title={t("en", "emergency.code.turnOff.sure")}
          text={t("en", "emergency.code.turnOff.means")}
          yes={t("en", "emergency.code.turnOff")}
          no={t("en", "emergency.code.keepOn")}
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
      await Share.share({ message: url });
    } catch {
      setProblem(t("en", "phone.card.shareFailed"));
    }
  }
  return (
    <>
      <CardFrame>
        <QrCode text={url} label={t("en", "emergency.code.label")} />
      </CardFrame>
      <Facts>
        <Fact copies name={t("en", "emergency.code.link")} value={url} />
      </Facts>
      <Text>{t("en", "phone.card.shareMeans")}</Text>
      <Button label={t("en", "phone.card.share")} onPress={() => void onShare()} />
      <Problem text={problem} />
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
