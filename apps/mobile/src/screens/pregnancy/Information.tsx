import { t, type CopyKey } from "@familia/copy";
import {
  COMMONLY_OFFERED,
  isAround,
  PREGNANCY_WARNING_SIGNS,
  type PregnancyProgress,
  type Trimester,
} from "@familia/domain";
import { ink, space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { useMe } from "../../lib/signed-in";
import { Card, Heading, Text } from "../../ui";

import { Fold } from "./Fold";

import type { ReactNode } from "react";

/** For everyone, always the same, whatever the person answered: the app doesn't judge answers. */
export const IfSomethingWorriesYou = () => (
  <View style={styles.worry}>
    <Text>{t("en", "pregnancy.worry")}</Text>
  </View>
);

const Source = ({ of }: { of: CopyKey }) => (
  <Text variant="bodySmall" emphasis="secondary">
    {t("en", "pregnancy.info.source", { source: t("en", of) })}
  </Text>
);

/**
 * Around everything medical that no doctor has reviewed yet. It is only for the test version, and
 * every part of this file that has such content is inside it.
 */
function Unreviewed({ children }: { children: ReactNode }) {
  if (!useMe().testersOnly) return null;
  return <>{children}</>;
}

const NotReviewed = () => (
  <Text variant="bodySmall" style={styles.strong}>
    {t("en", "pregnancy.info.notReviewed")}
  </Text>
);

/** Beside the question about movement. It never depends on the answer. */
export const AboutMovement = () => (
  <Unreviewed>
    <View style={styles.few}>
      <NotReviewed />
      <Text>{t("en", "pregnancy.info.movement")}</Text>
      <Source of="pregnancy.source.signs" />
    </View>
  </Unreviewed>
);

/**
 * `closed`: once nothing is followed any more. `isOver`: without the signs of a pregnancy that
 * goes on. Only if the person said that it ended: who just stops here may still be pregnant.
 */
export function WarningSigns({
  closed = false,
  isOver = false,
}: {
  closed?: boolean;
  isOver?: boolean;
}) {
  const signs = PREGNANCY_WARNING_SIGNS.filter(({ when }) => !isOver || when !== "during");
  const list = (
    <View style={styles.few}>
      <NotReviewed />
      <Text>{t("en", "pregnancy.signs.about")}</Text>
      {signs.map(({ id }) => (
        <View key={id} accessible style={styles.sign}>
          <Text>{"\u2022"}</Text>
          <Text style={styles.words}>{t("en", `pregnancy.sign.${id}`)}</Text>
        </View>
      ))}
      <Text>{t("en", "pregnancy.signs.notAll")}</Text>
      <Text>{t("en", "pregnancy.signs.after")}</Text>
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "pregnancy.info.general")}
      </Text>
      <Source of="pregnancy.source.signs" />
    </View>
  );
  const title = t("en", "pregnancy.signs.title");
  return (
    <Unreviewed>
      <Card style={styles.few}>
        {closed ? (
          // So that it is there and nobody has to read it.
          <Fold title={title}>{list}</Fold>
        ) : (
          <>
            <Heading>{title}</Heading>
            {list}
          </>
        )}
      </Card>
    </Unreviewed>
  );
}

const PARTS: { trimester: Trimester | null; title: CopyKey }[] = [
  { trimester: null, title: "pregnancy.offered.anyTime" },
  { trimester: 1, title: "pregnancy.trimester.1" },
  { trimester: 2, title: "pregnancy.trimester.2" },
  { trimester: 3, title: "pregnancy.trimester.3" },
];

type Item = (typeof COMMONLY_OFFERED)[number];

function when({ fromWeek, toWeek }: Item): string {
  return fromWeek === 0
    ? t("en", "pregnancy.offered.upTo", { to: toWeek })
    : t("en", "pregnancy.offered.weeks", { from: fromWeek, to: toWeek });
}

/** Whether a part is open from the start: the one they are in, and one with something for now. */
function isForNow(trimester: Trimester | null, progress: PregnancyProgress | null): boolean {
  if (trimester === null) return true;
  if (!progress) return false;
  return (
    trimester === progress.trimester ||
    COMMONLY_OFFERED.some((item) => item.trimester === trimester && isAround(item, progress.weeks))
  );
}

/** What is commonly offered in each part of pregnancy, each with its source. */
export const CommonlyOffered = ({ progress }: { progress: PregnancyProgress | null }) => (
  <Unreviewed>
    <Card style={styles.few}>
      <Heading>{t("en", "pregnancy.offered.title")}</Heading>
      <NotReviewed />
      <Text>{t("en", "pregnancy.info.general")}</Text>
      {PARTS.map(({ trimester, title }) => (
        <Fold key={title} title={t("en", title)} startsOpen={isForNow(trimester, progress)}>
          {COMMONLY_OFFERED.filter((item) => item.trimester === trimester).map((item) => (
            <View key={item.id} accessible>
              <Text style={styles.name}>{t("en", `pregnancy.offered.${item.id}`)}</Text>
              {trimester === null ? null : (
                <Text variant="bodySmall">
                  {progress && isAround(item, progress.weeks)
                    ? `${when(item)}. ${t("en", "pregnancy.offered.now")}`
                    : when(item)}
                </Text>
              )}
              <Text>{t("en", `pregnancy.offered.${item.id}.about`)}</Text>
              <Source of={`pregnancy.offered.${item.id}.source`} />
            </View>
          ))}
        </Fold>
      ))}
    </Card>
  </Unreviewed>
);

const styles = StyleSheet.create({
  worry: { backgroundColor: ink[50], borderRadius: 16, padding: space.s4 },
  few: { gap: space.s3 },
  strong: { fontWeight: "500" },
  name: { fontWeight: "600" },
  sign: { flexDirection: "row", gap: space.s2 },
  words: { flexShrink: 1 },
});
