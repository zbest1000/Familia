import { t } from "@familia/copy";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { fullName, whyOf } from "../../lib/family/family";
import { useDates } from "../../lib/me/dates";
import { useLoad } from "../../lib/use-load";
import { Card, Screen, Text, WhenLoaded } from "../../ui";
import { AskFirst } from "../me/parts";

import { OnlyWithFamilies, styles, WordHere, type Word } from "./parts";

export const BlockedScreen = () => (
  <OnlyWithFamilies>
    <Blocked />
  </OnlyWithFamilies>
);

/** Whom this person blocked, if anyone, and how to undo it. Never who blocked them. */
function Blocked() {
  const loaded = useLoad(() => api.listBlocks(), t("en", "family.loadFailed"));
  const { refresh } = loaded;
  const { day } = useDates();
  const [word, setWord] = useState<Word | null>(null);
  return (
    <Screen refresh={refresh}>
      <WordHere word={word} />
      <WhenLoaded of={loaded}>
        {(people) => (
          <>
            <Text emphasis="secondary">
              {t("en", people.length > 0 ? "blocked.intro" : "blocked.nobody")}
            </Text>
            {people.map(({ userId, firstName, lastName, blockedAt }) => {
              const date = day(blockedAt);
              const name = firstName
                ? fullName({ firstName, lastName })
                : t("en", "blocked.someone", { date });
              return (
                <Card key={userId} style={styles.part}>
                  <View>
                    <Text strong>{name}</Text>
                    {firstName ? (
                      <Text variant="bodySmall" emphasis="secondary">
                        {t("en", "blocked.on", { date })}
                      </Text>
                    ) : null}
                  </View>
                  <AskFirst
                    compact
                    open={t("en", "blocked.undo")}
                    label={`${t("en", "blocked.undo")}: ${name}`}
                    title={t("en", "blocked.undo.title")}
                    text={t("en", "blocked.undo.does")}
                    yes={t("en", "blocked.undo")}
                    no={t("en", "blocked.keep")}
                    look="main"
                    why={whyOf(t("en", "blocked.undo.failed"))}
                    onYes={async () => {
                      await api.unblockPerson(userId);
                      setWord((last) => ({
                        done: t("en", "blocked.undo.done"),
                        count: (last?.count ?? 0) + 1,
                      }));
                      await refresh();
                    }}
                  />
                </Card>
              );
            })}
          </>
        )}
      </WhenLoaded>
    </Screen>
  );
}
