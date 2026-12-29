import { t } from "@familia/copy";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { Share, View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { useFreshAuth } from "../../lib/me/fresh-auth";
import { useLoad } from "../../lib/use-load";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Heading, Problem, Screen, WhenLoaded } from "../../ui";

import { AskFirst, Known, Said, styles } from "./parts";
import { QrCode } from "./QrCode";

const why = (err: unknown) => whyFailed(err, t("en", "emergency.code.failed"));

/** The code that opens the card for anyone: on, off, and when it was used. */
export function EmergencyCodeScreen() {
  const go = useGo();
  const { moment } = useDates();
  const { withFreshAuth, freshAuth } = useFreshAuth();
  /** Only here, and only until the screen is left: it can't be shown again. */
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const loaded = useLoad(
    async () => {
      const [link, { card }] = await Promise.all([api.emergencyLink(), api.shownEmergencyCard()]);
      return { ...link, hasCard: card !== null };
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

  return (
    <Screen intro={t("en", "emergency.code.intro")}>
      {freshAuth}
      <View style={freshAuth ? { display: "none" } : { gap: 16 }}>
        <Said text={said} />
        <Problem text={problem} />
        <WhenLoaded of={loaded}>
          {({ link, openings, hasCard }) => (
            <>
              {link ? (
                <Card style={{ gap: 16 }}>
                  <Text>{t("en", "emergency.code.on", { time: moment(link.createdAt) })}</Text>
                  {url ? (
                    <NewCode url={url} />
                  ) : (
                    <Text emphasis="secondary">{t("en", "emergency.code.once")}</Text>
                  )}
                  <AskFirst
                    open={t("en", "emergency.code.replace")}
                    title={t("en", "emergency.code.replace.sure")}
                    text={t("en", "emergency.code.replace.means")}
                    yes={t("en", "emergency.code.replace")}
                    no={t("en", "emergency.code.keep")}
                    why={why}
                    onYes={make}
                  />
                  <AskFirst
                    open={t("en", "emergency.code.turnOff")}
                    title={t("en", "emergency.code.turnOff.sure")}
                    text={t("en", "emergency.code.turnOff.means")}
                    yes={t("en", "emergency.code.turnOff")}
                    no={t("en", "emergency.code.keepOn")}
                    why={why}
                    onYes={async () => {
                      await api.turnOffEmergencyLink();
                      setUrl(null);
                      setSaid(t("en", "emergency.code.turnedOff"));
                      await loaded.reload();
                    }}
                  />
                </Card>
              ) : (
                <Card style={styles.gap}>
                  <Text>
                    {t("en", hasCard ? "emergency.code.off" : "emergency.code.needsCard")}
                  </Text>
                  {hasCard ? (
                    <Button
                      label={t("en", "emergency.code.turnOn")}
                      busy={busy}
                      onPress={() => void onTurnOn()}
                    />
                  ) : (
                    <Button
                      look="second"
                      label={t("en", "emergency.make")}
                      onPress={() => go.to("EmergencyEdit")}
                    />
                  )}
                </Card>
              )}
              <Heading>{t("en", "emergency.code.openings")}</Heading>
              <Text emphasis="secondary">
                {t(
                  "en",
                  openings.length === 0
                    ? "emergency.code.openings.none"
                    : "emergency.code.openings.about",
                )}
              </Text>
              {openings.length > 0 ? (
                <Card style={styles.gap}>
                  {openings.map((time, at) => (
                    <Text key={at}>{moment(time)}</Text>
                  ))}
                </Card>
              ) : null}
            </>
          )}
        </WhenLoaded>
      </View>
    </Screen>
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
      <QrCode text={url} label={t("en", "emergency.code.label")} />
      <Known copies name={t("en", "emergency.code.link")} value={url} />
      <Text variant="bodySmall">{t("en", "phone.card.shareMeans")}</Text>
      <Button look="second" label={t("en", "phone.card.share")} onPress={() => void onShare()} />
      <Problem text={problem} />
    </>
  );
}
