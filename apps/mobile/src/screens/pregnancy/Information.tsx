import { t, type CopyKey } from "@familia/copy";
import {
  COMMONLY_OFFERED,
  isAround,
  PREGNANCY_WARNING_SIGNS,
  type PregnancyProgress,
  type Trimester,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { useMe } from "../../lib/signed-in";
import { Card, colors, Fold, Heading, Part, Rows, Text } from "../../ui";

import type { ReactNode } from "react";

/** For everyone, always the same, whatever the person answered: the app doesn't judge answers. */
export const IfSomethingWorriesYou = () => (
  <Card tone="soft">
    <Text>{t("en", "pregnancy.worry")}</Text>
  </Card>
);

const Source = ({ of }: { of: CopyKey }) => (
  <Text variant="legal" emphasis="secondary">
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
  <Text variant="bodySmall" strong>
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
 * All of them, open, with a line in red at the left. `closed`: once nothing is followed any more. `isOver`: without the signs of a pregnancy that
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
      <View style={styles.signs}>
        {signs.map(({ id }) => (
          <View key={id} accessible style={styles.sign}>
            <Text>{"\u2022"}</Text>
            <Text style={styles.words}>{t("en", `pregnancy.sign.${id}`)}</Text>
          </View>
        ))}
      </View>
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
      {closed ? (
        // So that it is there and nobody has to read it.
        <Fold title={title}>{list}</Fold>
      ) : (
        <View style={styles.now}>
          <Heading>{title}</Heading>
          {list}
        </View>
      )}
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

const hasNow = (items: readonly Item[], progress: PregnancyProgress | null): boolean =>
  progress !== null && items.some((item) => isAround(item, progress.weeks));

/**
 * What is commonly offered in each part of pregnancy, each with its source. Open from the start is
 * the part that they are in, and one with something for now.
 */
export const CommonlyOffered = ({ progress }: { progress: PregnancyProgress | null }) => (
  <Unreviewed>
    <Part title={t("en", "pregnancy.offered.title")}>
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "pregnancy.info.general")}
      </Text>
      <Rows>
        {PARTS.map(({ trimester, title }) => {
          const items = COMMONLY_OFFERED.filter((item) => item.trimester === trimester);
          const isNow = trimester !== null && hasNow(items, progress);
          return (
            <Fold
              key={title}
              title={t("en", title)}
              summary={isNow ? t("en", "pregnancy.offered.now") : undefined}
              startsOpen={isNow || (progress !== null && trimester === progress.trimester)}
            >
              <NotReviewed />
              {items.map((item) => (
                <Offered key={item.id} item={item} progress={progress} />
              ))}
            </Fold>
          );
        })}
      </Rows>
    </Part>
  </Unreviewed>
);

function Offered({ item, progress }: { item: Item; progress: PregnancyProgress | null }) {
  const isNow = progress !== null && isAround(item, progress.weeks);
  return (
    <View accessible style={styles.offered}>
      <Text strong>{t("en", `pregnancy.offered.${item.id}`)}</Text>
      {item.trimester === null ? null : (
        <Text variant="bodySmall" emphasis="secondary">
          {isNow ? `${when(item)}. ${t("en", "pregnancy.offered.now")}` : when(item)}
        </Text>
      )}
      <Text>{t("en", `pregnancy.offered.${item.id}.about`)}</Text>
      <Source of={`pregnancy.offered.${item.id}.source`} />
    </View>
  );
}

const styles = StyleSheet.create({
  few: { gap: space.s3 },
  now: {
    gap: space.s3,
    paddingLeft: space.s4,
    borderLeftWidth: 4,
    borderLeftColor: colors.alarm,
  },
  signs: { gap: space.s2 },
  sign: { flexDirection: "row", gap: space.s2 },
  words: { flexShrink: 1 },
  offered: { gap: 2 },
});
