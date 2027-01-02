import { t } from "@familia/copy";
import { guardianProblem, type GuardianInvite } from "@familia/sdk";
import { useEffect, useState } from "react";
import { AccessibilityInfo, View } from "react-native";

import { askAgain } from "../../lib/account";
import { api } from "../../lib/api";
import { usePerson } from "../../lib/signed-in";
import { useLoad } from "../../lib/use-load";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Part, Row, Rows, Screen, Text, WhenLoaded } from "../../ui";
import { ToKeptCard } from "../AccountScreen";
import { styles, WordHere, type Word } from "../family/parts";
import { LinkWithCode } from "../LinkWithCode";
import { SignOutButton } from "../SignOutButton";
import { SupportLink } from "../Support";

import { GuardianNotices } from "./GuardianNotices";

const MAKE_FAILED = t("en", "teen.link.makeFailed");

/**
 * In place of the app, for someone from 13 to 17 whom nobody has confirmed, or not any more. They ask a
 * parent or guardian here. It loads nothing about their health. As soon as someone has confirmed it, which
 * the app asks whenever it comes to the front, the app itself takes its place.
 */
export function GuardianWaitScreen() {
  const go = useGo();
  const { consents, familyEnabled } = usePerson();
  // Nobody is in a family without it.
  const mayBeInFamily =
    familyEnabled &&
    consents.some(({ kind, withdrawnAt }) => kind === "family_name_age" && !withdrawnAt);
  const loaded = useLoad(
    async () => {
      const [link, { notices }] = await Promise.all([api.guardianLink(), api.guardians()]);
      // That someone confirmed it once is not news for an account that is paused.
      return { link, notices: notices.filter(({ kind }) => kind !== "confirmed") };
    },
    t("en", "teen.wait.loadFailed"),
  );
  const { data, refresh } = loaded;
  /** What they just did to the link, until the page was loaded again. */
  const [mine, setMine] = useState<{ link: GuardianInvite | null } | null>(null);
  useEffect(() => setMine(null), [data]);
  const [word, setWord] = useState<Word | null>(null);
  const say = (said: Omit<Word, "count">) =>
    setWord((last) => ({ ...said, count: (last?.count ?? 0) + 1 }));

  // It takes the place of what was there, which a screen reader doesn't notice.
  const title = t("en", "teen.wait.title");
  useEffect(() => AccessibilityInfo.announceForAccessibility(title), [title]);

  async function changed(link: GuardianInvite | null, done: string) {
    setMine({ link });
    say({ done });
    await refresh();
  }
  /** Fails if it couldn't be made. Someone may have confirmed them meanwhile: then the app goes on. */
  async function make(done: string) {
    try {
      return await changed(await api.createGuardianLink(), done);
    } catch (err) {
      if ((await guardianProblem(err)) !== "no_guardian_needed") throw err;
      await askAgain();
    }
  }

  return (
    <Screen is="alone" title={title} resetOn="account" parts>
      {data ? <GuardianNotices notices={data.notices} onSeen={refresh} /> : null}
      <View style={styles.part}>
        <Text>{t("en", "teen.wait.why")}</Text>
        <Text>{t("en", "teen.wait.kept")}</Text>
        {mayBeInFamily ? <Text>{t("en", "phone.teen.families")}</Text> : null}
      </View>
      <View style={styles.part}>
        <WordHere word={word} />
        <WhenLoaded of={loaded}>
          {({ link }) => (
            <LinkWithCode
              isMain
              words="teen.link"
              link={mine ? mine.link : link}
              onBig={() => go.to("GuardianCode")}
              onNotShared={(problem) => say({ problem })}
              onMake={() =>
                make(t("en", "teen.link.made")).catch((err: unknown) =>
                  say({
                    problem: whyNotSurelySaved(err, {
                      failed: MAKE_FAILED,
                      unsure: t("en", "privacy.withdraw.unsure"),
                    }),
                  }),
                )
              }
              onReplace={() => make(t("en", "teen.link.replaced"))}
              onEnd={async () => {
                await api.endGuardianLink();
                await changed(null, t("en", "teen.link.ended"));
              }}
            />
          )}
        </WhenLoaded>
        <CheckAgain />
      </View>
      <Part title={t("en", "teen.wait.sees")}>
        <Text>{t("en", "teen.wait.sees.list")}</Text>
        <Text>{t("en", "teen.wait.sees.not")}</Text>
        <Text>{t("en", "teen.wait.sees.end")}</Text>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "teen.notReviewed")}
        </Text>
      </Part>
      <ToKeptCard />
      <Part title={t("en", "teen.wait.yours")}>
        <Text>{t("en", "teen.wait.yours.list")}</Text>
        <Rows>
          <Row kind="privacy" title={t("en", "phone.ui.agreed")} onPress={() => go.to("Privacy")} />
          <Row kind="devices" title={t("en", "me.devices")} onPress={() => go.to("Devices")} />
        </Rows>
      </Part>
      <Part title={t("en", "support.title")}>
        <SupportLink />
      </Part>
      <SignOutButton />
    </Screen>
  );
}

function CheckAgain() {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  async function onCheck() {
    setBusy(true);
    setAnswer(null);
    // Null: it can be used, and the app takes the place of this page.
    const words = await askAgain();
    setAnswer(words);
    setBusy(false);
    if (words) AccessibilityInfo.announceForAccessibility(words);
  }
  return (
    <>
      <Button
        look="second"
        busy={busy}
        busyLabel={t("en", "action.checking")}
        label={t("en", "teen.wait.check")}
        onPress={() => void onCheck()}
      />
      {answer ? <Text strong>{answer}</Text> : null}
    </>
  );
}
