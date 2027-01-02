import { t, type CopyKey } from "@familia/copy";
import { useState } from "react";

import { isAdult } from "../../lib/adult";
import { api } from "../../lib/api";
import { fullName } from "../../lib/family/family";
import { useDates } from "../../lib/me/dates";
import { useMe } from "../../lib/signed-in";
import { useLoad } from "../../lib/use-load";
import { useGo } from "../../navigation/go";
import { Button, Card, Empty, Heading, Part, Screen, Text, WhenLoaded } from "../../ui";
import { styles, WordHere, type Word } from "../family/parts";
import { SupportLink } from "../Support";

import { GuardianNotices } from "./GuardianNotices";
import { TeenCard } from "./TeenCard";

import type { MyGuardian, MyTeen } from "@familia/sdk";

/** Both sides: who confirmed my account, and whose account I confirmed. */
export function GuardianScreen() {
  const go = useGo();
  const mayConfirm = isAdult(useMe());
  const loaded = useLoad(() => api.guardians(), t("en", "teen.mine.loadFailed"));
  const { refresh } = loaded;
  const [word, setWord] = useState<Word | null>(null);
  /** Also if the page can't be loaded again, nobody stays here whose guardian they aren't any more. */
  const [ended, setEnded] = useState<readonly string[]>([]);

  async function onEnded(teen: MyTeen) {
    const done = t("en", "teen.mine.end.done", { name: fullName(teen) });
    setEnded((all) => [...all, teen.confirmedAt + teen.id]);
    setWord((last) => ({ done, count: (last?.count ?? 0) + 1 }));
    await refresh();
  }
  const confirm = (look: "main" | "second") =>
    mayConfirm ? (
      <Button
        look={look}
        label={t("en", "phone.teen.open")}
        onPress={() => go.to("GuardianConfirm")}
      />
    ) : null;

  return (
    <Screen refresh={refresh} parts>
      <WordHere word={word} />
      <WhenLoaded of={loaded}>
        {({ guardian, notices, teens: all }) => {
          // By when it was confirmed too: the same teen may have asked them again.
          const teens = all.filter((one) => !ended.includes(one.confirmedAt + one.id));
          return (
            <>
              <GuardianNotices notices={notices} onSeen={refresh} />
              {guardian ? <Guardian guardian={guardian} /> : null}
              {teens.length > 0 ? (
                <Part title={t("en", "teen.mine.teens")}>
                  {teens.map((teen) => (
                    <TeenCard key={teen.id} teen={teen} onEnded={() => onEnded(teen)} />
                  ))}
                  {confirm("second")}
                </Part>
              ) : null}
              {!guardian && teens.length === 0 ? (
                <Empty kind="family" text={t("en", "teen.mine.none")}>
                  <Text emphasis="secondary">{t("en", "teen.mine.none.how")}</Text>
                  {confirm("main")}
                </Empty>
              ) : null}
              <Text variant="bodySmall" emphasis="secondary">
                {t("en", "teen.notReviewed")}
              </Text>
            </>
          );
        }}
      </WhenLoaded>
    </Screen>
  );
}

/** For the teen. There is no button to end it: only the guardian can, so it says where to find help. */
function Guardian({ guardian }: { guardian: MyGuardian }) {
  const { day } = useDates();
  const { relationship, confirmedAt, cardOpenedAt } = guardian;
  return (
    <Part title={t("en", "teen.mine.guardian")}>
      <Card style={styles.part}>
        <Heading level={3}>{fullName(guardian)}</Heading>
        <Text>
          {t("en", "teen.mine.guardian.since", {
            relationship: t("en", `teen.relationship.${relationship}` as CopyKey),
            date: day(confirmedAt),
          })}
        </Text>
        <Text>{t("en", "teen.mine.guardian.sees")}</Text>
        <Text strong>
          {cardOpenedAt
            ? t("en", "teen.mine.guardian.cardOpened", { date: day(cardOpenedAt) })
            : t("en", "teen.mine.guardian.cardNever")}
        </Text>
      </Card>
      <Text>{t("en", "teen.mine.guardian.ends")}</Text>
      <SupportLink />
      <Text emphasis="secondary">{t("en", "teen.mine.guardian.until")}</Text>
    </Part>
  );
}
