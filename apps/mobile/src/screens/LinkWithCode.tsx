import { t } from "@familia/copy";
import { useState } from "react";
import { Share, View } from "react-native";

import { errand } from "../lib/lock/away";
import { useDates } from "../lib/me/dates";
import { whyNotSurelySaved } from "../lib/why-failed";
import { Button, Buttons, Fact, Facts, Part, Text } from "../ui";

import { styles } from "./family/parts";
import { CardFrame } from "./me/CardView";
import { AskFirst } from "./me/parts";
import { QrCode } from "./me/QrCode";

const whyNot = (failed: string) => (err: unknown) =>
  whyNotSurelySaved(err, { failed, unsure: t("en", "privacy.withdraw.unsure") });

/**
 * A link of theirs with its code, for someone else: to join a family, or to confirm a teen. Both have the
 * same words for the same thing, so `words` is what those begin with. What is done is up to the page.
 */
export function LinkWithCode({
  words,
  link,
  isMain,
  onMake,
  onBig,
  onNotShared,
  onReplace,
  onEnd,
}: {
  words: "family.link" | "teen.link";
  /** The one that works now. Its address has a secret, so it is only here and in the code. */
  link: { url: string; expiresAt: string } | null;
  /** Whether nothing else on the page is what it is for. */
  isMain: boolean;
  /** Makes the first one, and says itself if that failed. */
  onMake: () => Promise<void>;
  /** To the code as wide as the phone. */
  onBig: () => void;
  onNotShared: (why: string) => unknown;
  /** These two fail if it didn't work. Then the question stays open. */
  onReplace: () => Promise<unknown>;
  onEnd: () => Promise<unknown>;
}) {
  const { date } = useDates();
  const [busy, setBusy] = useState(false);
  const look = isMain ? "main" : "second";

  async function onShare(url: string) {
    try {
      // With a sentence: whoever gets a bare address doesn't know what it is, or whether to open it.
      await errand(() => Share.share({ message: t("en", `${words}.message`, { url }) }));
    } catch {
      onNotShared(t("en", `${words}.shareFailed`));
    }
  }

  return (
    <Part title={t("en", `${words}.title`)}>
      <Text>{t("en", `${words}.intro`)}</Text>
      {link ? (
        <>
          <Button
            look={look}
            label={t("en", "action.share")}
            accessibilityLabel={`${t("en", "action.share")}: ${t("en", `${words}.label`)}`}
            onPress={() => void onShare(link.url)}
          />
          <CardFrame>
            <View style={styles.part}>
              <QrCode text={link.url} label={t("en", `${words}.code`)} />
              <Text emphasis="secondary">
                {t("en", `${words}.until`, { date: date(link.expiresAt) })}
              </Text>
            </View>
          </CardFrame>
          <Facts>
            <Fact copies name={t("en", `${words}.label`)} value={link.url} />
          </Facts>
          <Buttons>
            <Button look="quiet" label={t("en", "family.link.big")} onPress={onBig} />
            <AskFirst
              opener="quiet"
              open={t("en", `${words}.replace`)}
              title={t("en", `${words}.replace.title`)}
              text={t("en", `${words}.stops`)}
              yes={t("en", `${words}.replace`)}
              no={t("en", `${words}.keep`)}
              look="main"
              why={whyNot(t("en", `${words}.makeFailed`))}
              onYes={onReplace}
            />
            <AskFirst
              opener="quiet"
              open={t("en", `${words}.end`)}
              title={t("en", `${words}.end.title`)}
              text={t("en", `${words}.stops`)}
              yes={t("en", `${words}.end`)}
              no={t("en", `${words}.keep`)}
              why={whyNot(t("en", `${words}.endFailed`))}
              onYes={onEnd}
            />
          </Buttons>
        </>
      ) : (
        <Button
          look={look}
          label={t("en", `${words}.make`)}
          busy={busy}
          onPress={() => {
            setBusy(true);
            void onMake().finally(() => setBusy(false));
          }}
        />
      )}
    </Part>
  );
}
