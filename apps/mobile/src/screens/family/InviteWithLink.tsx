import { t } from "@familia/copy";
import { useState } from "react";
import { Share, View } from "react-native";

import { api } from "../../lib/api";
import { orNotManager, whyNoFamily, whyOf, type Truth } from "../../lib/family/family";
import { errand } from "../../lib/lock/away";
import { useDates } from "../../lib/me/dates";
import { useGo } from "../../navigation/go";
import { Button, Buttons, Fact, Facts, Part, Text } from "../../ui";
import { CardFrame } from "../me/CardView";
import { AskFirst } from "../me/parts";
import { QrCode } from "../me/QrCode";

import { styles, type Word } from "./parts";

import type { FamilyLink } from "@familia/sdk";

const MAKE_FAILED = t("en", "family.link.makeFailed");

/** The link and its code, for whoever manages the family. */
export function InviteWithLink({
  familyId,
  link,
  isMain,
  onDone,
  whyMissing,
}: {
  familyId: string;
  /** The one that works now. */
  link: FamilyLink | null;
  /** Whether nothing else on the page is what it is for. */
  isMain: boolean;
  onDone: (said: Omit<Word, "count">) => Promise<void>;
  whyMissing: (err: unknown, truth: Truth) => Promise<string | null>;
}) {
  const go = useGo();
  const { date } = useDates();
  const [busy, setBusy] = useState(false);
  const look = isMain ? "main" : "second";

  async function onMake() {
    setBusy(true);
    try {
      await api.createFamilyLink(familyId);
      await onDone({ done: t("en", "family.link.made") });
    } catch (err) {
      const problem = await whyMissing(
        err,
        orNotManager(() => MAKE_FAILED),
      ).catch(() => whyNoFamily(err, MAKE_FAILED));
      await onDone({ problem });
    }
    setBusy(false);
  }

  async function onShare(url: string) {
    try {
      await errand(() => Share.share({ message: url }));
    } catch {
      await onDone({ problem: t("en", "family.link.shareFailed") });
    }
  }

  return (
    <Part title={t("en", "family.link.title")}>
      <Text>{t("en", "family.link.intro")}</Text>
      {link ? (
        <>
          <CardFrame>
            <View style={styles.part}>
              <QrCode text={link.url} label={t("en", "family.link.code")} />
              <Text emphasis="secondary">
                {t("en", "family.link.until", { date: date(link.expiresAt) })}
              </Text>
            </View>
          </CardFrame>
          <Button
            look={look}
            label={t("en", "action.share")}
            accessibilityLabel={`${t("en", "action.share")}: ${t("en", "family.link.label")}`}
            onPress={() => void onShare(link.url)}
          />
          <Facts>
            <Fact copies name={t("en", "family.link.label")} value={link.url} />
          </Facts>
          <Buttons>
            <Button
              look="quiet"
              label={t("en", "family.link.big")}
              onPress={() => go.to("FamilyCode", { id: familyId })}
            />
            <AskFirst
              opener="quiet"
              open={t("en", "family.link.replace")}
              title={t("en", "family.link.replace.title")}
              text={t("en", "family.link.stops")}
              yes={t("en", "family.link.replace")}
              no={t("en", "family.link.keep")}
              look="main"
              why={whyOf(MAKE_FAILED)}
              onYes={async () => {
                try {
                  await api.createFamilyLink(familyId);
                } catch (err) {
                  const problem = await whyMissing(
                    err,
                    orNotManager(() => MAKE_FAILED),
                  );
                  return onDone({ problem });
                }
                return onDone({ done: t("en", "family.link.replaced") });
              }}
            />
            <AskFirst
              opener="quiet"
              open={t("en", "family.link.end")}
              title={t("en", "family.link.end.title")}
              text={t("en", "family.link.stops")}
              yes={t("en", "family.link.end")}
              no={t("en", "family.link.keep")}
              why={whyOf(t("en", "family.link.endFailed"))}
              onYes={async () => {
                try {
                  await api.endFamilyLink(familyId);
                } catch (err) {
                  // It may be off already, from another device.
                  const isOff = t("en", "family.link.ended");
                  const why = await whyMissing(
                    err,
                    orNotManager((now) => (now.link ? t("en", "family.link.endFailed") : isOff)),
                  );
                  return onDone(why === isOff ? { done: why } : { problem: why });
                }
                return onDone({ done: t("en", "family.link.ended") });
              }}
            />
          </Buttons>
        </>
      ) : (
        <Button
          look={look}
          label={t("en", "family.link.make")}
          busy={busy}
          onPress={() => void onMake()}
        />
      )}
    </Part>
  );
}
